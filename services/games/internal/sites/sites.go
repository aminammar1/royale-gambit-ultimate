// Package sites reads a player's games from Lichess and Chess.com, and a FIDE player's
// over-the-board games from the tournaments Lichess broadcasts, newest first, standard chess
// only, as PGN texts. All are public APIs: no token, a User-Agent that names the project, one
// request at a time, and a pause when a site says we are too fast.
package sites

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Fetcher calls emit with each game's PGN, at most max games. An error from emit stops it.
type Fetcher interface {
	Fetch(ctx context.Context, username string, max int, emit func(pgn string) error) error
}

var (
	// ErrNoSuchPlayer: the site does not know the username.
	ErrNoSuchPlayer = errors.New("no such player on this site")
	// ErrRateLimited: the site kept refusing after the pauses it asks for.
	ErrRateLimited = errors.New("the site is limiting our requests; try again later")
)

type stepsKey struct{}

// WithSteps gives ctx a reporter for the steps between games: an over-the-board import calls it
// with the tournaments read so far and those found so far.
func WithSteps(ctx context.Context, step func(done, total int)) context.Context {
	return context.WithValue(ctx, stepsKey{}, step)
}

func reportStep(ctx context.Context, done, total int) {
	if step, ok := ctx.Value(stepsKey{}).(func(done, total int)); ok {
		step(done, total)
	}
}

type knownKey struct{}

// WithKnown tells a fetcher which games the archive already has, by the hash the pgn package
// gives them ("broadcast:<id>"), so a fetcher that knows a game's id before reading it (the
// broadcasts) need not read it again. known is called once for each game passed over this way,
// so the caller may count it.
func WithKnown(ctx context.Context, known func(hash string) bool) context.Context {
	return context.WithValue(ctx, knownKey{}, known)
}

// Known says whether the archive already has the game with this hash; false when ctx does not say.
func Known(ctx context.Context, hash string) bool {
	known, ok := ctx.Value(knownKey{}).(func(string) bool)
	return ok && known(hash)
}

type yearsKey struct{}

// WithYears limits an import to games played from one year to another, both included (over the
// board, to tournaments played then); 0 leaves that end open.
func WithYears(ctx context.Context, from, to int) context.Context {
	return context.WithValue(ctx, yearsKey{}, [2]int{from, to})
}

func yearsOf(ctx context.Context) (from, to int) {
	y, _ := ctx.Value(yearsKey{}).([2]int)
	return y[0], y[1]
}

// retries is how many times a request refused with 429 is tried again.
const retries = 3

// Sleep waits d or until ctx ends; the default Wait.
func Sleep(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}

type client struct {
	userAgent string
	http      *http.Client
	wait      func(context.Context, time.Duration) error
	// pause is how long the site asks us to wait after a 429.
	pause time.Duration
}

// get sends a GET and answers the response once it is not a 429. The caller closes the body.
func (c client) get(ctx context.Context, rawURL, accept string) (*http.Response, error) {
	return c.send(ctx, http.MethodGet, rawURL, accept, "")
}

// send is get with any method and a plain-text body.
func (c client) send(ctx context.Context, method, rawURL, accept, body string) (*http.Response, error) {
	hc := c.http
	if hc == nil {
		hc = &http.Client{Timeout: 5 * time.Minute}
	}
	wait := c.wait
	if wait == nil {
		wait = Sleep
	}
	for attempt := 0; ; attempt++ {
		req, err := http.NewRequestWithContext(ctx, method, rawURL, strings.NewReader(body))
		if err != nil {
			return nil, err
		}
		if body != "" {
			req.Header.Set("Content-Type", "text/plain")
		}
		req.Header.Set("User-Agent", c.userAgent)
		req.Header.Set("Accept", accept)
		resp, err := hc.Do(req)
		if err != nil {
			return nil, fmt.Errorf("reaching the site: %w", err)
		}
		switch {
		case resp.StatusCode == http.StatusTooManyRequests:
			_ = resp.Body.Close()
			if attempt == retries {
				return nil, ErrRateLimited
			}
			if err := wait(ctx, retryAfter(resp, c.pause)); err != nil {
				return nil, err
			}
		case resp.StatusCode == http.StatusNotFound:
			_ = resp.Body.Close()
			return nil, ErrNoSuchPlayer
		case resp.StatusCode != http.StatusOK:
			_ = resp.Body.Close()
			return nil, fmt.Errorf("the site answered %s", resp.Status)
		default:
			return resp, nil
		}
	}
}

func retryAfter(resp *http.Response, fallback time.Duration) time.Duration {
	if s, err := strconv.Atoi(resp.Header.Get("Retry-After")); err == nil && s > 0 && s <= 300 {
		return time.Duration(s) * time.Second
	}
	return fallback
}

// Lichess reads /api/games/user/{name} as NDJSON, one game a line, newest first.
type Lichess struct {
	Base      string
	UserAgent string
	HTTP      *http.Client
	Wait      func(context.Context, time.Duration) error
}

// Fetch implements Fetcher.
func (l *Lichess) Fetch(ctx context.Context, username string, max int, emit func(string) error) error {
	c := client{userAgent: l.UserAgent, http: l.HTTP, wait: l.Wait, pause: time.Minute}
	// Standard speeds and Chess960 only: other variants are perfs of their own, so max then counts
	// these games.
	q := url.Values{"max": {strconv.Itoa(max)}, "pgnInJson": {"true"}, "clocks": {"false"}, "evals": {"false"},
		"perfType": {"ultraBullet,bullet,blitz,rapid,classical,correspondence,chess960"}}
	if from, to := yearsOf(ctx); from > 0 || to > 0 {
		if from > 0 {
			q.Set("since", strconv.FormatInt(time.Date(from, 1, 1, 0, 0, 0, 0, time.UTC).UnixMilli(), 10))
		}
		if to > 0 {
			q.Set("until", strconv.FormatInt(time.Date(to+1, 1, 1, 0, 0, 0, 0, time.UTC).UnixMilli(), 10))
		}
	}
	resp, err := c.get(ctx, l.Base+"/api/games/user/"+url.PathEscape(username)+"?"+q.Encode(), "application/x-ndjson")
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	sc := bufio.NewScanner(resp.Body)
	sc.Buffer(make([]byte, 64*1024), 4*1024*1024)
	sent := 0
	for sc.Scan() && sent < max {
		var g struct {
			Variant string `json:"variant"`
			PGN     string `json:"pgn"`
		}
		if json.Unmarshal(sc.Bytes(), &g) != nil || g.PGN == "" {
			continue
		}
		// A standard game from a set position is still standard chess; Chess960 is kept too.
		if g.Variant != "standard" && g.Variant != "fromPosition" && g.Variant != "chess960" {
			continue
		}
		if err := emit(g.PGN); err != nil {
			return err
		}
		sent++
	}
	if err := sc.Err(); err != nil {
		return fmt.Errorf("reading Lichess's answer: %w", err)
	}
	return nil
}

// ChessCom reads the monthly archives of /pub/player/{name}, newest month first.
type ChessCom struct {
	Base      string
	UserAgent string
	HTTP      *http.Client
	Wait      func(context.Context, time.Duration) error
	// Now is the clock for walking back through the months; time.Now when nil.
	Now func() time.Time
}

// Fetch implements Fetcher. The months come from the account's archive list; when Chess.com has
// none for an account it still knows (some titled players' list answers 404 while their months
// answer), every month is tried, newest first, back to when the account was opened.
func (cc *ChessCom) Fetch(ctx context.Context, username string, max int, emit func(string) error) error {
	c := client{userAgent: cc.UserAgent, http: cc.HTTP, wait: cc.Wait, pause: 10 * time.Second}
	player := cc.Base + "/pub/player/" + url.PathEscape(strings.ToLower(username))
	prefix := player + "/games/"
	var archives struct {
		Archives []string `json:"archives"`
	}
	err := c.getJSON(ctx, prefix+"archives", &archives)
	if errors.Is(err, ErrNoSuchPlayer) {
		archives.Archives, err = cc.allMonths(ctx, c, player, prefix)
	}
	if err != nil {
		return err
	}
	from, to := yearsOf(ctx)
	sent := 0
	for i := len(archives.Archives) - 1; i >= 0 && sent < max; i-- {
		month := archives.Archives[i]
		// Only the site's own archive pages: never a URL the answer points elsewhere.
		if !strings.HasPrefix(month, prefix) {
			continue
		}
		// A month page is …/games/YYYY/MM: one outside the years asked is not read.
		if y, err := strconv.Atoi(strings.SplitN(strings.TrimPrefix(month, prefix), "/", 2)[0]); err == nil &&
			((from > 0 && y < from) || (to > 0 && y > to)) {
			continue
		}
		var page struct {
			Games []struct {
				Rules string `json:"rules"`
				PGN   string `json:"pgn"`
			} `json:"games"`
		}
		if err := c.getJSON(ctx, month, &page); err != nil {
			if errors.Is(err, ErrNoSuchPlayer) {
				continue // an empty month
			}
			return err
		}
		for j := len(page.Games) - 1; j >= 0 && sent < max; j-- {
			g := page.Games[j]
			if (g.Rules != "chess" && g.Rules != "chess960") || g.PGN == "" {
				continue
			}
			if err := emit(g.PGN); err != nil {
				return err
			}
			sent++
		}
	}
	return nil
}

// allMonths lists the archive pages of every month from the account's opening to now, oldest
// first, as the archive list would; ErrNoSuchPlayer when Chess.com does not know the account.
func (cc *ChessCom) allMonths(ctx context.Context, c client, player, prefix string) ([]string, error) {
	var profile struct {
		Joined int64 `json:"joined"`
	}
	if err := c.getJSON(ctx, player, &profile); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	if cc.Now != nil {
		now = cc.Now().UTC()
	}
	from := time.Unix(profile.Joined, 0).UTC()
	// Chess.com opened in 2007; an account cannot be older, nor opened in the future.
	if first := time.Date(2007, 1, 1, 0, 0, 0, 0, time.UTC); from.Before(first) || from.After(now) {
		from = first
	}
	var months []string
	for m := time.Date(from.Year(), from.Month(), 1, 0, 0, 0, 0, time.UTC); !m.After(now); m = m.AddDate(0, 1, 0) {
		months = append(months, fmt.Sprintf("%s%04d/%02d", prefix, m.Year(), m.Month()))
	}
	return months, nil
}

func (c client) getJSON(ctx context.Context, rawURL string, v any) error {
	resp, err := c.get(ctx, rawURL, "application/json")
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if err := json.NewDecoder(io.LimitReader(resp.Body, 64<<20)).Decode(v); err != nil {
		return fmt.Errorf("reading the site's answer: %w", err)
	}
	return nil
}
