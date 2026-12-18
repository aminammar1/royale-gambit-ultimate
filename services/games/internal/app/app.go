// Package app is the HTTP layer of contracts/openapi/games.yaml: health, metrics, saving and
// searching games, and imports (JSON, or their progress as server-sent events).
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
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"go.opentelemetry.io/contrib/instrumentation/github.com/gin-gonic/gin/otelgin"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/auth"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/explorer"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/httpx"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/pgn"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/players"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/store"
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
	// MaxImport caps max_games (config MAX_IMPORT_GAMES).
	MaxImport int
	// Explorer answers /v1/explorer from lichess's opening explorer.
	Explorer *explorer.Explorer
	// Players answers /v1/players: FIDE's list and players' pictures.
	Players *players.Directory
}

type server struct{ Options }

const (
	maxPGNBytes = 5 << 20
	maxPGNGames = 2000
	userKey     = "user_id"
)

// pollEvery is how often an import's stream looks for news; keepAliveEvery how often a quiet
// stream writes a comment so proxies keep it open.
var (
	pollEvery      = 300 * time.Millisecond
	keepAliveEvery = 5 * time.Second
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

	v1 := r.Group("/v1", s.authenticate)
	v1.POST("/games", s.saveGames)
	v1.GET("/games", s.searchGames)
	v1.DELETE("/games", s.deleteGames)
	v1.GET("/games/stats", s.playerStats)
	v1.GET("/games/shelves", s.shelves)
	v1.GET("/collections", s.listCollections)
	v1.POST("/collections", s.createCollection)
	v1.PATCH("/collections/:id", s.renameCollection)
	v1.DELETE("/collections/:id", s.deleteCollection)
	v1.GET("/games/storage", s.storage)
	v1.GET("/games/:id", s.getGame)
	v1.DELETE("/games/:id", s.deleteGame)
	v1.GET("/players/accounts", s.searchAccounts)
	v1.GET("/players/ratings", s.accountRatings)
	v1.GET("/players/fide", s.searchFide)
	v1.GET("/players/fide/:id", s.fidePlayer)
	v1.GET("/players/fide/:id/photo", s.fidePhoto)
	v1.GET("/players/chesscom/:username/avatar", s.chesscomAvatar)
	v1.GET("/explorer", s.explore)
	v1.GET("/explorer/games/:db/:id", s.explorerGame)
	v1.GET("/explorer/popular", s.popular)
	v1.POST("/imports", s.startImport)
	v1.GET("/imports/:id", s.getImport)

	r.NoRoute(func(c *gin.Context) { httpx.WriteProblem(c, http.StatusNotFound, "no such route") })
	r.NoMethod(func(c *gin.Context) {
		// Gin's own Allow can name a method of a neighbouring route; list the path's own.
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

// authenticate reads the owner from the token's `sub`; without a valid token, 401.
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

func owner(c *gin.Context) uuid.UUID { return c.MustGet(userKey).(uuid.UUID) }

func invalid(c *gin.Context, detail string) {
	httpx.Abort(c, httpx.NewProblem(c, http.StatusBadRequest, "invalid-request", "Invalid request", detail))
}

func tooLarge(c *gin.Context, detail string) {
	httpx.Abort(c, httpx.NewProblem(c, http.StatusRequestEntityTooLarge, "too-large", "Too large", detail))
}

func (s *server) internal(c *gin.Context, err error) {
	if errors.Is(err, context.Canceled) {
		c.Abort()
		return
	}
	s.Log.ErrorContext(c.Request.Context(), "request failed", "error", err)
	httpx.WriteProblem(c, http.StatusInternalServerError, "unexpected error")
}

// decode reads a JSON body strictly (no unknown fields), within limit bytes.
func decode(c *gin.Context, limit int64, v any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, limit))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			tooLarge(c, fmt.Sprintf("the body is over %d MB", limit>>20))
		} else {
			invalid(c, "the body is not the JSON this route takes: "+err.Error())
		}
		return false
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		invalid(c, "the body holds more than one JSON value")
		return false
	}
	return true
}

type rejected struct {
	Index  int    `json:"index"`
	Reason string `json:"reason"`
}

func (s *server) saveGames(c *gin.Context) {
	var req struct {
		PGN        *string    `json:"pgn"`
		Collection *uuid.UUID `json:"collection_id"`
	}
	// The PGN plus its JSON escaping.
	if !decode(c, 2*maxPGNBytes, &req) {
		return
	}
	if req.PGN == nil {
		invalid(c, "pgn is required")
		return
	}
	if !plainText(*req.PGN) {
		invalid(c, "the PGN must be UTF-8 text without NUL characters")
		return
	}
	if len(*req.PGN) > maxPGNBytes {
		tooLarge(c, "the PGN is over 5 MB")
		return
	}
	parsed, err := pgn.Read(strings.NewReader(*req.PGN), maxPGNGames)
	if errors.Is(err, pgn.ErrTooMany) {
		tooLarge(c, fmt.Sprintf("the PGN holds more than %d games", maxPGNGames))
		return
	}
	if err != nil {
		invalid(c, err.Error())
		return
	}
	if len(parsed) == 0 {
		invalid(c, "there is no game in the PGN")
		return
	}
	var good []*pgn.Game
	bad := []rejected{}
	for _, p := range parsed {
		if p.Err != nil {
			bad = append(bad, rejected{Index: p.Index, Reason: p.Err.Error()})
			continue
		}
		good = append(good, p.Game)
	}
	res := store.SaveResult{Saved: []store.Summary{}}
	if len(good) > 0 {
		if req.Collection != nil {
			res, err = s.Store.SaveInto(c.Request.Context(), owner(c), *req.Collection, good)
		} else {
			res, err = s.Store.SaveGames(c.Request.Context(), owner(c), "pgn", nil, good)
		}
		if errors.Is(err, store.ErrNotFound) {
			httpx.WriteProblem(c, http.StatusNotFound, "no such database")
			return
		}
		if err != nil {
			s.internal(c, err)
			return
		}
	}
	if res.Saved == nil {
		res.Saved = []store.Summary{}
	}
	c.JSON(http.StatusOK, gin.H{"saved": len(res.Saved), "duplicates": res.Duplicates, "rejected": bad, "games": res.Saved})
}

var (
	ecoPattern      = regexp.MustCompile(`^[A-E][0-9]{0,2}$`)
	usernamePattern = regexp.MustCompile(`^[A-Za-z0-9_-]{2,30}$`)
	enums           = map[string][]string{
		"color": {"white", "black"}, "result": {"win", "loss", "draw"}, "source": {"lichess", "chesscom", "otb", "pgn"},
		"speed":   {"bullet", "blitz", "rapid", "classical", "correspondence"},
		"variant": {"standard", "chess960"},
		"sort":    {"newest", "oldest", "rating", "longest", "shortest"},
	}
)

func (s *server) searchGames(c *gin.Context) {
	q := c.Request.URL.Query()
	f := store.Filter{
		Q: q.Get("q"), Player: q.Get("player"), Color: q.Get("color"), Result: q.Get("result"),
		ECO: q.Get("eco"), Source: q.Get("source"), Speed: q.Get("speed"), Variant: q.Get("variant"), Sort: q.Get("sort"),
		Cursor: q.Get("cursor"), Limit: 50,
	}
	// A typed parameter that is present must be valid; empty is not a value.
	for name, allowed := range enums {
		if v := q.Get(name); q.Has(name) && !contains(allowed, v) {
			invalid(c, fmt.Sprintf("%s must be one of %s", name, strings.Join(allowed, ", ")))
			return
		}
	}
	switch {
	case !plainText(f.Q) || !plainText(f.Player) || !plainText(f.Cursor):
		invalid(c, "q, player and cursor must be UTF-8 text without NUL characters")
		return
	case len(f.Q) > 100, len(f.Player) > 60, len(f.Cursor) > 200:
		invalid(c, "q, player or cursor is too long")
		return
	case (f.Color != "" || f.Result != "") && f.Player == "":
		invalid(c, "color and result are read from a player's side: give player too")
		return
	case q.Has("eco") && !ecoPattern.MatchString(f.ECO):
		invalid(c, "eco is a code such as C95, or its first letters (C, C9)")
		return
	}
	if q.Has("reviewed") {
		v := q.Get("reviewed")
		if v != "true" && v != "false" {
			invalid(c, "reviewed must be true or false")
			return
		}
		reviewed := v == "true"
		f.Reviewed = &reviewed
	}
	var ok bool
	if f.Collection, ok = collectionQuery(c); !ok {
		return
	}
	for name, dst := range map[string]**time.Time{"from": &f.From, "to": &f.To} {
		if q.Has(name) {
			d, err := time.Parse(time.DateOnly, q.Get(name))
			if err != nil {
				invalid(c, name+" is a date such as 2026-11-28")
				return
			}
			*dst = &d
		}
	}
	if q.Has("limit") {
		n, err := strconv.Atoi(q.Get("limit"))
		if err != nil || n < 1 || n > 100 {
			invalid(c, "limit is a whole number from 1 to 100")
			return
		}
		f.Limit = n
	}
	games, next, err := s.Store.Search(c.Request.Context(), owner(c), f)
	if errors.Is(err, store.ErrBadCursor) {
		invalid(c, "cursor is not one this service gave for this sort")
		return
	}
	if err != nil {
		s.internal(c, err)
		return
	}
	total, err := s.Store.Count(c.Request.Context(), owner(c), f)
	if err != nil {
		s.internal(c, err)
		return
	}
	var nextCursor *string
	if next != "" {
		nextCursor = &next
	}
	c.JSON(http.StatusOK, gin.H{"items": games, "next_cursor": nextCursor, "total": total})
}

// firstN is the n characters after marker in text, or "".
func firstN(text, marker string, n int) string {
	i := strings.Index(text, marker)
	if i < 0 || i+len(marker)+n > len(text) {
		return ""
	}
	return text[i+len(marker) : i+len(marker)+n]
}

// plainText is UTF-8 without NUL, which Postgres text cannot hold.
func plainText(s string) bool { return utf8.ValidString(s) && !strings.ContainsRune(s, 0) }

func contains(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

func (s *server) playerStats(c *gin.Context) {
	player := c.Query("player")
	if player == "" || len(player) > 60 || !plainText(player) {
		invalid(c, "player is a name of 1 to 60 characters")
		return
	}
	st, err := s.Store.PlayerStats(c.Request.Context(), owner(c), player)
	if err != nil {
		s.internal(c, err)
		return
	}
	c.JSON(http.StatusOK, st)
}

var lichessGameID = regexp.MustCompile(`^[A-Za-z0-9]{8}$`)

func (s *server) explorerFailed(c *gin.Context, err error) {
	switch {
	case errors.Is(err, explorer.ErrLichessNeeded):
		httpx.Abort(c, httpx.NewProblem(c, http.StatusForbidden, "lichess-needed", "Lichess sign-in needed",
			"The Lichess database is read with your own Lichess account: sign in with Lichess first."))
	case errors.Is(err, explorer.ErrInvalidPosition):
		httpx.Abort(c, httpx.NewProblem(c, http.StatusBadRequest, "invalid-position", "Invalid position",
			"Lichess's explorer does not take this position."))
	case errors.Is(err, explorer.ErrNotFound):
		httpx.WriteProblem(c, http.StatusNotFound, "no such game")
	case errors.Is(err, explorer.ErrUnavailable):
		s.Log.WarnContext(c.Request.Context(), "explorer", "error", err)
		c.Header("Retry-After", "5")
		httpx.Abort(c, httpx.NewProblem(c, http.StatusServiceUnavailable, "explorer-unavailable", "Explorer unavailable",
			"Lichess's opening explorer is busy or down; try again shortly."))
	default:
		s.internal(c, err)
	}
}

func (s *server) explore(c *gin.Context) {
	q := c.Request.URL.Query()
	db, fen := q.Get("db"), q.Get("fen")
	if db != "masters" && db != "lichess" && db != "mine" {
		invalid(c, "db is masters, lichess or mine")
		return
	}
	if fen == "" || len(fen) > 100 || !plainText(fen) {
		invalid(c, "fen is the position, as a FEN")
		return
	}
	key, err := pgn.PositionKey(fen)
	if err != nil {
		httpx.Abort(c, httpx.NewProblem(c, http.StatusBadRequest, "invalid-position", "Invalid position", err.Error()))
		return
	}
	if db == "mine" {
		s.myExplorer(c, key)
		return
	}
	r, cached, err := s.Explorer.Explore(c.Request.Context(), db, key, owner(c))
	if err != nil {
		s.explorerFailed(c, err)
		return
	}
	if cached {
		c.Header("X-Cache", "hit")
	}
	c.JSON(http.StatusOK, r)
}

// myExplorer answers the player's own games at the position (key from pgn.PositionKey).
func (s *server) myExplorer(c *gin.Context, key string) {
	position := strings.TrimSuffix(key, " 0 1")
	m, err := s.Store.MyExplorer(c.Request.Context(), owner(c), position)
	if err != nil {
		s.internal(c, err)
		return
	}
	r := explorer.Result{DB: "mine", White: m.White, Draws: m.Draws, Black: m.Black,
		Moves: []explorer.Move{}, TopGames: []explorer.Game{}}
	if eco, name, ok := pgn.OpeningOf(position); ok {
		r.Opening = &explorer.Opening{ECO: eco, Name: name}
	}
	for _, mv := range m.Moves {
		r.Moves = append(r.Moves, explorer.Move{UCI: mv.UCI, SAN: mv.SAN, White: mv.White, Draws: mv.Draws, Black: mv.Black})
	}
	for _, g := range m.Top {
		var winner *string
		switch g.Result {
		case "1-0":
			w := "white"
			winner = &w
		case "0-1":
			b := "black"
			winner = &b
		}
		var year *int
		if g.PlayedAt != nil {
			y := g.PlayedAt.Year()
			year = &y
		}
		r.TopGames = append(r.TopGames, explorer.Game{ID: g.ID.String(), Winner: winner, Year: year, UCI: g.UCI,
			White: explorer.Player{Name: g.White, Rating: g.WhiteElo}, Black: explorer.Player{Name: g.Black, Rating: g.BlackElo}})
	}
	c.JSON(http.StatusOK, r)
}

func (s *server) popular(c *gin.Context) {
	items, err := s.Store.Popular(c.Request.Context(), 7)
	if err != nil {
		s.internal(c, err)
		return
	}
	if items == nil {
		items = []store.PopularGame{}
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

func (s *server) explorerGame(c *gin.Context) {
	db, id := c.Param("db"), c.Param("id")
	if (db != "masters" && db != "lichess") || !lichessGameID.MatchString(id) {
		invalid(c, "db is masters or lichess, and the id 8 letters and digits")
		return
	}
	text, err := s.Explorer.GamePGN(c.Request.Context(), db, id)
	if err != nil {
		s.explorerFailed(c, err)
		return
	}
	// Opened from the explorer: it counts toward the week's popular games.
	if g, err := pgn.One(text); err == nil {
		v := store.Viewed{DB: db, ID: id, White: g.White, Black: g.Black, Result: g.Result}
		if g.PlayedAt != nil {
			y := g.PlayedAt.Year()
			v.Year = &y
		} else if y, err := strconv.Atoi(firstN(g.Raw, "[Date \"", 4)); err == nil {
			v.Year = &y
		}
		if g.Event != "" {
			v.Event = &g.Event
		}
		if err := s.Store.RecordView(c.Request.Context(), owner(c), v); err != nil {
			s.Log.WarnContext(c.Request.Context(), "recording a view", "error", err)
		}
	}
	c.JSON(http.StatusOK, gin.H{"pgn": text})
}

func sameInt(a, b *int) bool { return (a == nil) == (b == nil) && (a == nil || *a == *b) }

func idParam(c *gin.Context) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		invalid(c, "id is a UUID")
		return uuid.Nil, false
	}
	return id, true
}

func (s *server) getGame(c *gin.Context) {
	id, ok := idParam(c)
	if !ok {
		return
	}
	g, err := s.Store.Get(c.Request.Context(), owner(c), id)
	if errors.Is(err, store.ErrNotFound) {
		httpx.WriteProblem(c, http.StatusNotFound, "no such game")
		return
	}
	if err != nil {
		s.internal(c, err)
		return
	}
	c.JSON(http.StatusOK, g)
}

func (s *server) deleteGame(c *gin.Context) {
	// /v1/games/stats and /storage are routes of their own, GET only; the router hands their
	// DELETE to this one.
	if p := c.Param("id"); p == "stats" || p == "storage" || p == "shelves" {
		c.Header("Allow", "GET")
		httpx.WriteProblem(c, http.StatusMethodNotAllowed, "method not allowed on this route")
		return
	}
	id, ok := idParam(c)
	if !ok {
		return
	}
	err := s.Store.Delete(c.Request.Context(), owner(c), id)
	if errors.Is(err, store.ErrNotFound) {
		httpx.WriteProblem(c, http.StatusNotFound, "no such game")
		return
	}
	if err != nil {
		s.internal(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (s *server) deleteGames(c *gin.Context) {
	q := c.Request.URL.Query()
	player, all := q.Get("player"), q.Get("all")
	switch {
	case q.Has("all") && all != "true" && all != "false":
		invalid(c, "all is true or false")
		return
	case q.Has("player") && (player == "" || len(player) > 60 || !plainText(player)):
		invalid(c, "player is a name of 1 to 60 characters")
		return
	case q.Has("player") && all == "true":
		invalid(c, "give player, or all=true, not both")
		return
	case !q.Has("player") && all != "true":
		invalid(c, "give player to delete one player's games, or all=true to delete every game")
		return
	}
	n, err := s.Store.DeleteGames(c.Request.Context(), owner(c), player)
	if err != nil {
		s.internal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": n})
}

func (s *server) storage(c *gin.Context) {
	st, err := s.Store.Storage(c.Request.Context(), owner(c))
	if err != nil {
		s.internal(c, err)
		return
	}
	c.JSON(http.StatusOK, st)
}

func (s *server) playersFailed(c *gin.Context, err error) {
	switch {
	case errors.Is(err, players.ErrNotFound):
		httpx.WriteProblem(c, http.StatusNotFound, "no such player or picture")
	case errors.Is(err, players.ErrUnavailable), errors.Is(err, context.DeadlineExceeded):
		s.Log.WarnContext(c.Request.Context(), "players", "error", err)
		c.Header("Retry-After", "5")
		httpx.Abort(c, httpx.NewProblem(c, http.StatusServiceUnavailable, "players-unavailable", "Players unavailable",
			"The players' directory or their pictures cannot be reached just now; try again shortly."))
	default:
		s.internal(c, err)
	}
}

var fideIDPattern = regexp.MustCompile(`^[0-9]{1,10}$`)

func (s *server) searchAccounts(c *gin.Context) {
	found, err := s.Players.Accounts(c.Request.Context(), c.Query("q"))
	if errors.Is(err, players.ErrNotFound) {
		invalid(c, "q is the start of a username: 3 to 30 letters, digits, - or _")
		return
	}
	if err != nil {
		s.playersFailed(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": found})
}

func (s *server) accountRatings(c *gin.Context) {
	site, name := c.Query("site"), c.Query("username")
	if (site != "lichess" && site != "chesscom") || !usernamePattern.MatchString(name) {
		invalid(c, "site is lichess or chesscom, username 2 to 30 letters, digits, - or _")
		return
	}
	r, err := s.Players.Ratings(c.Request.Context(), site, name)
	if err != nil {
		s.playersFailed(c, err)
		return
	}
	c.JSON(http.StatusOK, r)
}

func (s *server) searchFide(c *gin.Context) {
	q := strings.TrimSpace(c.Query("q"))
	if utf8.RuneCountInString(q) < 3 || len(c.Query("q")) > 60 || !plainText(q) {
		invalid(c, "q is a name of 3 to 60 characters")
		return
	}
	found, err := s.Players.SearchFide(c.Request.Context(), q)
	if err != nil {
		s.playersFailed(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": found})
}

func (s *server) fidePlayer(c *gin.Context) {
	id := c.Param("id")
	if !fideIDPattern.MatchString(id) {
		invalid(c, "id is a FIDE id, digits only")
		return
	}
	p, err := s.Players.Fide(c.Request.Context(), id)
	if err != nil {
		s.playersFailed(c, err)
		return
	}
	c.JSON(http.StatusOK, p)
}

func (s *server) fidePhoto(c *gin.Context) {
	id, size := c.Param("id"), c.DefaultQuery("size", "small")
	switch {
	case !fideIDPattern.MatchString(id):
		invalid(c, "id is a FIDE id, digits only")
		return
	case size != "small" && size != "medium":
		invalid(c, "size is small or medium")
		return
	}
	img, err := s.Players.FidePhoto(c.Request.Context(), id, size)
	if err != nil {
		s.playersFailed(c, err)
		return
	}
	picture(c, img)
}

func (s *server) chesscomAvatar(c *gin.Context) {
	name := c.Param("username")
	if !usernamePattern.MatchString(name) {
		invalid(c, "username is 2 to 30 letters, digits, - or _")
		return
	}
	img, err := s.Players.ChessComAvatar(c.Request.Context(), name)
	if err != nil {
		s.playersFailed(c, err)
		return
	}
	picture(c, img)
}

// picture answers an image the app may keep a day.
func picture(c *gin.Context, img players.Image) {
	c.Header("Cache-Control", "private, max-age=86400")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Data(http.StatusOK, img.Type, img.Bytes)
}

func (s *server) startImport(c *gin.Context) {
	var req struct {
		Site     string          `json:"site"`
		Username string          `json:"username"`
		MaxGames json.RawMessage `json:"max_games"`
		FromYear json.RawMessage `json:"from_year"`
		ToYear   json.RawMessage `json:"to_year"`
	}
	if !decode(c, 4096, &req) {
		return
	}
	limit := s.MaxImport
	var maxGames *int
	if req.MaxGames != nil {
		// Left out is the default; given, it is a whole number (null is not).
		var n int
		if err := json.Unmarshal(req.MaxGames, &n); err != nil || string(req.MaxGames) == "null" {
			invalid(c, "max_games is a whole number from 1 to 2000")
			return
		}
		maxGames = &n
	}
	switch {
	case req.Site != "lichess" && req.Site != "chesscom" && req.Site != "otb":
		invalid(c, "site is lichess, chesscom or otb")
		return
	case !usernamePattern.MatchString(req.Username):
		invalid(c, "username is 2 to 30 letters, digits, - or _")
		return
	case req.Site == "otb" && !fideIDPattern.MatchString(req.Username):
		invalid(c, "for otb, username is the player's FIDE id, digits only")
		return
	}
	// Years: whole numbers from 1990 to 2100, the first not after the last.
	var years store.Years
	for _, y := range []struct {
		raw json.RawMessage
		dst **int
	}{{req.FromYear, &years.From}, {req.ToYear, &years.To}} {
		if y.raw == nil {
			continue
		}
		var n int
		if err := json.Unmarshal(y.raw, &n); err != nil || string(y.raw) == "null" || n < 1990 || n > 2100 {
			invalid(c, "from_year and to_year are years from 1990 to 2100")
			return
		}
		*y.dst = &n
	}
	switch {
	case years.From != nil && years.To != nil && *years.From > *years.To:
		invalid(c, "from_year is not after to_year")
		return
	case maxGames != nil && (*maxGames < 1 || *maxGames > 2000):
		invalid(c, "max_games is from 1 to 2000")
		return
	case maxGames != nil:
		limit = min(*maxGames, s.MaxImport)
	}
	// An over-the-board import shows the player's name; the id is checked by the import itself,
	// so a directory that is down only leaves the name out.
	player := ""
	if req.Site == "otb" && s.Players != nil {
		p, err := s.Players.Fide(c.Request.Context(), req.Username)
		if errors.Is(err, players.ErrNotFound) {
			invalid(c, "no FIDE player has this id")
			return
		}
		player = p.Name
	}
	job, created, err := s.Store.CreateImport(c.Request.Context(), owner(c), req.Site, req.Username, player, limit, years)
	if errors.Is(err, store.ErrTooManyImports) {
		httpx.Abort(c, httpx.NewProblem(c, http.StatusTooManyRequests, "too-many-imports", "Too many imports",
			fmt.Sprintf("%d imports are already queued or running; wait for one to end", store.MaxLiveImports)))
		return
	}
	if err != nil {
		s.internal(c, err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusAccepted
	}
	c.JSON(status, job)
}

func (s *server) getImport(c *gin.Context) {
	id, ok := idParam(c)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	job, err := s.Store.GetImport(ctx, owner(c), id)
	if errors.Is(err, store.ErrNotFound) {
		httpx.WriteProblem(c, http.StatusNotFound, "no such import")
		return
	}
	if err != nil {
		s.internal(c, err)
		return
	}
	if !strings.Contains(c.GetHeader("Accept"), "text/event-stream") {
		c.JSON(http.StatusOK, job)
		return
	}
	h := c.Writer.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-cache")
	h.Set("X-Accel-Buffering", "no")
	c.Status(http.StatusOK)
	send := func(event string, v any) {
		data, _ := json.Marshal(v)
		_, _ = fmt.Fprintf(c.Writer, "event: %s\ndata: %s\n\n", event, data)
		c.Writer.Flush()
	}
	if job.Status == "queued" || job.Status == "running" {
		send("progress", job)
	}
	quiet := time.Now()
	for job.Status == "queued" || job.Status == "running" {
		select {
		case <-ctx.Done():
			return
		case <-time.After(pollEvery):
		}
		next, err := s.Store.GetImport(ctx, owner(c), id)
		if err != nil {
			if ctx.Err() == nil {
				s.Log.WarnContext(ctx, "import stream", "error", err)
				send("error", httpx.NewProblem(c, http.StatusInternalServerError, "", "", "unexpected error"))
			}
			return
		}
		if next.Status != job.Status || next.Fetched != job.Fetched || next.Saved != job.Saved || next.Duplicates != job.Duplicates ||
			next.Waiting != job.Waiting || !sameInt(next.Searched, job.Searched) || !sameInt(next.ToSearch, job.ToSearch) {
			job = next
			if job.Status == "queued" || job.Status == "running" {
				send("progress", job)
			}
			quiet = time.Now()
		} else if time.Since(quiet) > keepAliveEvery {
			// A quiet import may be a dead one: end it if it has not moved for too long, so
			// the stream (and the username) is never held forever.
			if _, err := s.Store.ExpireIfStale(ctx, id); err != nil && ctx.Err() == nil {
				s.Log.WarnContext(ctx, "import stream", "error", err)
			}
			_, _ = fmt.Fprint(c.Writer, ": importing\n\n")
			c.Writer.Flush()
			quiet = time.Now()
		}
	}
	send("done", job)
}
