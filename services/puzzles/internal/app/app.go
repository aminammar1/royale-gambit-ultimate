// Package app is the HTTP layer of contracts/openapi/puzzles.yaml: health, metrics, the next and
// the daily puzzle, attempts, and the player's record.
package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"go.opentelemetry.io/contrib/instrumentation/github.com/gin-gonic/gin/otelgin"

	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/auth"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/httpx"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/puzzle"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/store"
)

// Pinger is the broker as readiness sees it.
type Pinger interface{ Ping() error }

// Options wires the service.
type Options struct {
	Service  string
	Store    *store.Store
	Broker   Pinger
	Verifier *auth.Verifier
	Log      *slog.Logger
}

type server struct{ Options }

const userKey = "user_id"

var (
	idRe    = regexp.MustCompile(`^[A-Za-z0-9]{5,8}$`)
	uciRe   = regexp.MustCompile(`^[a-h][1-8][a-h][1-8][nbrq]?$`)
	themeRe = regexp.MustCompile(`^[A-Za-z0-9]{1,40}$`)
)

// New returns the service router.
func New(opts Options) *gin.Engine {
	s := &server{opts}
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.HandleMethodNotAllowed = true
	r.Use(otelgin.Middleware(opts.Service), httpx.RequestID(), httpx.Observe(opts.Log), httpx.Recover(opts.Log))

	r.GET("/health/live", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"status": "ok"}) })
	r.GET("/health/ready", s.ready)
	r.GET("/metrics", gin.WrapH(promhttp.Handler()))

	v1 := r.Group("/v1/puzzles", s.authenticate)
	v1.GET("/next", s.next)
	v1.GET("/daily", s.daily)
	v1.GET("/me", s.record)
	v1.GET("/me/daily", s.dailyMonth)
	v1.GET("/me/history", s.history)
	v1.POST("/:id/attempts", s.attempt)
	v1.GET("/run", s.run)
	v1.POST("/runs", s.fileRun)
	v1.GET("/themes", s.themes)
	v1.GET("/me/progress", s.progress)

	r.NoRoute(func(c *gin.Context) { httpx.WriteProblem(c, http.StatusNotFound, "no such route") })
	r.NoMethod(func(c *gin.Context) {
		c.Header("Allow", allowed(r.Routes(), c.Request.URL.Path))
		httpx.WriteProblem(c, http.StatusMethodNotAllowed, "method not allowed on this route")
	})
	return r
}

// allowed lists the methods registered for path, matching :params segment by segment and
// preferring a static segment over a parameter, as the router does.
func allowed(routes gin.RoutesInfo, path string) string {
	parts := strings.Split(strings.Trim(path, "/"), "/")
	best, methods := -1, []string{}
	for _, rt := range routes {
		pat := strings.Split(strings.Trim(rt.Path, "/"), "/")
		if len(pat) != len(parts) {
			continue
		}
		static, ok := 0, true
		for i, seg := range pat {
			switch {
			case strings.HasPrefix(seg, ":"):
			case seg == parts[i]:
				static++
			default:
				ok = false
			}
		}
		switch {
		case !ok || static < best:
		case static > best:
			best, methods = static, []string{rt.Method}
		default:
			methods = append(methods, rt.Method)
		}
	}
	sort.Strings(methods)
	return strings.Join(methods, ", ")
}

func (s *server) ready(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), time.Second)
	defer cancel()
	if err := s.Store.Ping(ctx); err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"status": "postgres unavailable"})
		return
	}
	if err := s.Broker.Ping(); err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"status": "rabbitmq unavailable"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

// authenticate reads the player from the token's `sub`; without a valid token, 401.
func (s *server) authenticate(c *gin.Context) {
	raw, ok := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
	if !ok || raw == "" {
		s.unauthorized(c)
		return
	}
	claims, err := s.Verifier.Verify(raw)
	if err != nil {
		s.unauthorized(c)
		return
	}
	id, err := uuid.Parse(claims.Subject)
	if err != nil {
		s.unauthorized(c)
		return
	}
	// A token issued before its account was deleted lives on for minutes: it writes nothing more.
	if gone, err := s.Store.Deleted(c.Request.Context(), id); err != nil || gone {
		if err != nil {
			s.internal(c, err)
			c.Abort()
			return
		}
		s.unauthorized(c)
		return
	}
	c.Set(userKey, id)
	c.Next()
}

func (s *server) unauthorized(c *gin.Context) {
	c.Header("WWW-Authenticate", `Bearer realm="royale-gambit"`)
	httpx.WriteProblem(c, http.StatusUnauthorized, "a valid bearer token is needed")
}

func player(c *gin.Context) uuid.UUID { return c.MustGet(userKey).(uuid.UUID) }

func invalid(c *gin.Context, detail string) {
	httpx.Abort(c, httpx.NewProblem(c, http.StatusBadRequest, "invalid-request", "Invalid request", detail))
}

func (s *server) internal(c *gin.Context, err error) {
	if errors.Is(err, context.Canceled) {
		c.Abort()
		return
	}
	s.Log.ErrorContext(c.Request.Context(), "request failed", "error", err)
	httpx.WriteProblem(c, http.StatusInternalServerError, "unexpected error")
}

type puzzleJSON struct {
	ID      string   `json:"id"`
	Number  int      `json:"number"`
	FEN     string   `json:"fen"`
	Moves   []string `json:"moves"`
	Rating  int      `json:"rating"`
	Themes  []string `json:"themes"`
	GameURL *string  `json:"game_url"`
}

func toJSON(p puzzle.Puzzle) puzzleJSON {
	out := puzzleJSON{ID: p.ID, Number: p.Number, FEN: p.FEN, Moves: p.Moves, Rating: p.Rating, Themes: p.Themes}
	if p.GameURL != "" {
		out.GameURL = &p.GameURL
	}
	return out
}

func noPuzzles(c *gin.Context, detail string) {
	httpx.Abort(c, httpx.NewProblem(c, http.StatusNotFound, "no-puzzles", "No puzzles", detail))
}

func (s *server) next(c *gin.Context) {
	theme, given := c.GetQuery("theme")
	if given && !themeRe.MatchString(theme) {
		invalid(c, "theme is a Lichess theme key, letters and digits")
		return
	}
	f := store.Filter{Theme: theme}
	for _, q := range []struct {
		name string
		into *int
	}{{"min", &f.Min}, {"max", &f.Max}} {
		if v, given := c.GetQuery(q.name); given {
			n, err := strconv.Atoi(v)
			if err != nil || n < 0 || n > 4000 || (q.name == "max" && n < 1) {
				invalid(c, q.name+" is a rating from 0 (max: 1) to 4000")
				return
			}
			*q.into = n
		}
	}
	if f.Max > 0 && f.Max <= f.Min {
		invalid(c, "max must be above min")
		return
	}
	p, err := s.Store.Next(c.Request.Context(), player(c), f)
	if errors.Is(err, store.ErrNotFound) {
		noPuzzles(c, "no puzzle left to try for this player and theme")
		return
	}
	if err != nil {
		s.internal(c, err)
		return
	}
	c.JSON(http.StatusOK, toJSON(p))
}

func (s *server) daily(c *gin.Context) {
	date, given := c.GetQuery("date")
	if !given {
		date = time.Now().UTC().Format(time.DateOnly)
	}
	if _, err := time.Parse(time.DateOnly, date); err != nil {
		invalid(c, "date is YYYY-MM-DD")
		return
	}
	p, err := s.Store.Daily(c.Request.Context(), date)
	if errors.Is(err, store.ErrNotFound) {
		noPuzzles(c, "no puzzles are loaded")
		return
	}
	if err != nil {
		s.internal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"date": date, "puzzle": toJSON(p)})
}

func (s *server) dailyMonth(c *gin.Context) {
	start, err := time.Parse("2006-01", c.Query("month"))
	if err != nil {
		invalid(c, "month is YYYY-MM")
		return
	}
	var dates []string
	for d := start; d.Month() == start.Month(); d = d.AddDate(0, 0, 1) {
		dates = append(dates, d.Format(time.DateOnly))
	}
	days, err := s.Store.DailyMonth(c.Request.Context(), player(c), dates)
	if errors.Is(err, store.ErrNotFound) {
		noPuzzles(c, "no puzzles are loaded")
		return
	}
	if err != nil {
		s.internal(c, err)
		return
	}
	out := make([]gin.H, len(days))
	for i, d := range days {
		out[i] = gin.H{"date": d.Date, "puzzle": toJSON(d.Puzzle), "state": d.State}
	}
	c.JSON(http.StatusOK, gin.H{"month": c.Query("month"), "days": out})
}

func (s *server) attempt(c *gin.Context) {
	id := c.Param("id")
	if !idRe.MatchString(id) {
		invalid(c, "id is a Lichess puzzle id")
		return
	}
	var req struct {
		Moves         *[]string `json:"moves"`
		Hint          flag      `json:"hint"`
		SolutionShown flag      `json:"solution_shown"`
	}
	if !decodeBody(c, &req) {
		return
	}
	if req.Moves == nil {
		invalid(c, "moves is required")
		return
	}
	if len(*req.Moves) > 40 {
		invalid(c, "at most 40 moves")
		return
	}
	for _, m := range *req.Moves {
		if !uciRe.MatchString(m) {
			invalid(c, "moves are UCI, like e2e4 or e7e8q")
			return
		}
	}
	p, err := s.Store.Get(c.Request.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		httpx.Abort(c, httpx.NewProblem(c, http.StatusNotFound, "not-found", "Not found", "no such puzzle"))
		return
	}
	if err != nil {
		s.internal(c, err)
		return
	}
	out, err := s.Store.Attempt(c.Request.Context(), player(c), p, store.Try{Moves: *req.Moves, Hint: bool(req.Hint), SolutionShown: bool(req.SolutionShown)})
	if errors.Is(err, puzzle.ErrBadMoves) {
		invalid(c, "moves go on after the puzzle ended")
		return
	}
	if err != nil {
		s.internal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"correct": out.Correct, "rated": out.Rated, "rating_before": out.RatingBefore,
		"rating": ratingJSON(out.Rating), "streak": out.Streak, "solution": p.Moves,
	})
}

// flag is a JSON boolean that may be left out but not sent as null (the contract says boolean).
type flag bool

func (f *flag) UnmarshalJSON(b []byte) error {
	if string(b) == "null" {
		return errors.New("a flag is true or false, not null")
	}
	return json.Unmarshal(b, (*bool)(f))
}

func ratingJSON(r puzzle.Rating) gin.H {
	return gin.H{
		"rating": int(r.Rating + 0.5), "deviation": int(r.Deviation + 0.5),
		"provisional": r.Deviation > puzzle.ProvisionalAbove,
	}
}

func dated(d *store.Dated) any {
	if d == nil {
		return nil
	}
	return gin.H{"value": d.Value, "at": d.At.UTC()}
}

func (s *server) record(c *gin.Context) {
	rec, err := s.Store.Record(c.Request.Context(), player(c))
	if err != nil {
		s.internal(c, err)
		return
	}
	recent := make([]gin.H, len(rec.Recent))
	for i, a := range rec.Recent {
		recent[i] = gin.H{"puzzle_id": a.PuzzleID, "number": a.Number, "themes": a.Themes, "correct": a.Correct,
			"rated": a.Rated, "rating_change": a.RatingChange, "at": a.At.UTC()}
	}
	c.JSON(http.StatusOK, gin.H{
		"rating": ratingJSON(rec.Rating), "peak": dated(rec.Peak), "streak": rec.Streak, "climb": rec.Climb,
		"longest_streak": dated(rec.LongestStreak), "solved": rec.Solved, "failed": rec.Failed, "recent": recent,
	})
}

func (s *server) history(c *gin.Context) {
	days := 84
	if v, given := c.GetQuery("days"); given {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 366 {
			invalid(c, "days is a whole number from 1 to 366")
			return
		}
		days = n
	}
	points, err := s.Store.History(c.Request.Context(), player(c), days)
	if err != nil {
		s.internal(c, err)
		return
	}
	out := make([]gin.H, len(points))
	for i, p := range points {
		out[i] = gin.H{"date": p.Date.Format(time.DateOnly), "rating": p.Rating}
	}
	c.JSON(http.StatusOK, out)
}

// decodeBody reads one JSON value with no unknown fields into v; false once it answered 400.
func decodeBody(c *gin.Context, v any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		invalid(c, "the body is not the JSON this route takes: "+err.Error())
		return false
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		invalid(c, "the body holds more than one JSON value")
		return false
	}
	return true
}

func (s *server) run(c *gin.Context) {
	n := 60
	if v, given := c.GetQuery("count"); given {
		k, err := strconv.Atoi(v)
		if err != nil || k < 1 || k > 100 {
			invalid(c, "count is a whole number from 1 to 100")
			return
		}
		n = k
	}
	ps, err := s.Store.Run(c.Request.Context(), player(c), n)
	if err != nil {
		s.internal(c, err)
		return
	}
	out := make([]puzzleJSON, len(ps))
	for i, p := range ps {
		out[i] = toJSON(p)
	}
	c.JSON(http.StatusOK, out)
}

func bestJSON(b *store.Best) any {
	if b == nil {
		return nil
	}
	return gin.H{"score": b.Score, "at": b.At.UTC(), "runs": b.Runs}
}

// fileRun stores a finished run. shortcut: the score is the app's word (runs are unrated and
// local-first); check the moves server-side if runs ever get a leaderboard.
func (s *server) fileRun(c *gin.Context) {
	var req struct {
		ID         *uuid.UUID `json:"id"`
		Mode       *string    `json:"mode"`
		Score      *int       `json:"score"`
		Mistakes   *int       `json:"mistakes"`
		BestCombo  *int       `json:"best_combo"`
		DurationMS *int       `json:"duration_ms"`
	}
	if !decodeBody(c, &req) {
		return
	}
	if req.ID == nil {
		invalid(c, "id is required: the run's own UUID")
		return
	}
	if req.Mode == nil || (*req.Mode != "storm" && *req.Mode != "rush") {
		invalid(c, "mode is storm or rush")
		return
	}
	for _, f := range []struct {
		name string
		v    *int
		max  int
	}{{"score", req.Score, 100}, {"mistakes", req.Mistakes, 100}, {"best_combo", req.BestCombo, 100}, {"duration_ms", req.DurationMS, 3600000}} {
		if f.v == nil || *f.v < 0 || *f.v > f.max {
			invalid(c, fmt.Sprintf("%s is a whole number from 0 to %d", f.name, f.max))
			return
		}
	}
	best, newBest, err := s.Store.FileRun(c.Request.Context(), player(c), store.RunScore{
		ID: *req.ID, Mode: *req.Mode, Score: *req.Score, Mistakes: *req.Mistakes, BestCombo: *req.BestCombo, DurationMS: *req.DurationMS,
	})
	if errors.Is(err, store.ErrRunTaken) {
		httpx.Abort(c, httpx.NewProblem(c, http.StatusConflict, "run-taken", "Run already filed", "this run id was filed by someone else or in another mode"))
		return
	}
	if err != nil {
		s.internal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"mode": *req.Mode, "best": bestJSON(&best), "new_best": newBest})
}

func (s *server) themes(c *gin.Context) {
	ts, err := s.Store.Themes(c.Request.Context())
	if err != nil {
		s.internal(c, err)
		return
	}
	out := make([]gin.H, len(ts))
	for i, t := range ts {
		out[i] = gin.H{"theme": t.Theme, "puzzles": t.Puzzles}
	}
	c.JSON(http.StatusOK, out)
}

func (s *server) progress(c *gin.Context) {
	p, err := s.Store.Progress(c.Request.Context(), player(c))
	if err != nil {
		s.internal(c, err)
		return
	}
	themes := make([]gin.H, len(p.Themes))
	for i, t := range p.Themes {
		themes[i] = gin.H{"theme": t.Key, "tried": t.Tried, "solved": t.Solved}
	}
	bands := make([]gin.H, len(p.Bands))
	for i, b := range p.Bands {
		bands[i] = gin.H{"from": b.Key, "tried": b.Tried, "solved": b.Solved}
	}
	c.JSON(http.StatusOK, gin.H{"themes": themes, "bands": bands, "storm": bestJSON(p.Storm), "rush": bestJSON(p.Rush)})
}
