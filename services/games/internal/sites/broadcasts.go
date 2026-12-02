package sites

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Broadcasts reads a FIDE player's over-the-board games from the tournaments Lichess broadcasts:
// the player is looked up by FIDE id in Lichess's copy of FIDE's list, the broadcasts that name
// their surname are searched, newest first, and in each the player's own games (the tournament's
// player page, by FIDE id) are read one by one, but for those the archive has (WithKnown); a game is kept when its WhiteFideId or
// BlackFideId is the player's. Unfinished games are left out, and so are games never played (a
// knockout's placeholders, forfeits without a move), comments and side lines:
// only the moves are kept.
type Broadcasts struct {
	Base      string
	UserAgent string
	HTTP      *http.Client
	Wait      func(context.Context, time.Duration) error
	// Pages is how many pages of search results (24 tournaments each) are read; 20 when 0.
	Pages int
	// Index, when set, holds the broadcast database's games: they are taken from it, and only
	// tournaments played after it ends are searched and read one by one.
	Index OTBIndex
}

// OTBIndex is the broadcast database, loaded month by month.
type OTBIndex interface {
	// OTBGames emits the player's standard and Chess960 games, newest first, between the years from and to
	// (0 leaves an end open): those whose FIDE id is fideID, or, where a side has none, whose
	// name has nameKey (NameKey). An error from emit stops it.
	OTBGames(ctx context.Context, fideID, nameKey string, from, to int, emit func(id, pgn string) error) error
	// OTBUntil is when the index ends: every broadcast game before it is in the index.
	OTBUntil(ctx context.Context) (time.Time, error)
}

var errEnough = errors.New("enough games")

// FidePlayer is a player in Lichess's copy of FIDE's rating list.
type FidePlayer struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

// LookUp finds the player with this FIDE id; ErrNoSuchPlayer when there is none.
func (b *Broadcasts) LookUp(ctx context.Context, fideID string) (FidePlayer, error) {
	var p FidePlayer
	if _, err := strconv.Atoi(fideID); err != nil {
		return p, ErrNoSuchPlayer
	}
	err := b.client().getJSON(ctx, b.Base+"/api/fide/player/"+url.PathEscape(fideID), &p)
	if err == nil && p.Name == "" {
		err = ErrNoSuchPlayer
	}
	return p, err
}

func (b *Broadcasts) client() client {
	return client{userAgent: b.UserAgent, http: b.HTTP, wait: b.Wait, pause: time.Minute}
}

// Fetch implements Fetcher; username is the FIDE id.
func (b *Broadcasts) Fetch(ctx context.Context, fideID string, max int, emit func(string) error) error {
	player, err := b.LookUp(ctx, fideID)
	if err != nil {
		return err
	}
	c := b.client()
	pages := b.Pages
	if pages <= 0 {
		pages = 20
	}
	from, to := yearsOf(ctx)
	seen := map[string]bool{}
	sent, read, found := 0, 0, 0
	var until int64 // Unix ms: tournaments that ended before are in the index
	inIndex := map[string]bool{}
	if b.Index != nil {
		end, err := b.Index.OTBUntil(ctx)
		if err != nil {
			return err
		}
		if !end.IsZero() {
			until = end.UnixMilli()
		}
		err = b.Index.OTBGames(ctx, strconv.Itoa(player.ID), NameKey(player.Name), from, to, func(id, text string) error {
			if sent >= max {
				return errEnough
			}
			if Known(ctx, "broadcast:"+id) {
				return nil
			}
			if err := emit(withVariantTag(text)); err != nil {
				return err
			}
			inIndex[id] = true
			sent++
			return nil
		})
		if err != nil && !errors.Is(err, errEnough) {
			return err
		}
		// The index has answered: the crawl only adds the weeks since it ends, so Lichess limiting
		// the search is waited out briefly, then the import ends with what it has.
		c.pause = 5 * time.Second
		// A tournament that runs over the index's end has its first games there: not read again.
		outer := ctx
		ctx = WithKnown(ctx, func(hash string) bool {
			return inIndex[strings.TrimPrefix(hash, "broadcast:")] || Known(outer, hash)
		})
	}
	for page := 1; page <= pages && sent < max; page++ {
		var answer struct {
			NextPage *int `json:"nextPage"`
			Results  []struct {
				Tour struct {
					ID    string  `json:"id"`
					Dates []int64 `json:"dates"`
				} `json:"tour"`
			} `json:"currentPageResults"`
		}
		q := url.Values{"q": {surname(player.Name)}, "page": {strconv.Itoa(page)}}
		if err := c.getJSON(ctx, b.Base+"/api/broadcast/search?"+q.Encode(), &answer); err != nil {
			return b.crawlFailed(err)
		}
		// Newest tournament first, whatever order the search gives.
		tours := answer.Results
		sort.SliceStable(tours, func(i, j int) bool { return lastDate(tours[i].Tour.Dates) > lastDate(tours[j].Tour.Dates) })
		var todo []string
		for _, t := range tours {
			if tourID.MatchString(t.Tour.ID) && !seen[t.Tour.ID] && within(t.Tour.Dates, from, to) &&
				(until == 0 || len(t.Tour.Dates) == 0 || lastDate(t.Tour.Dates) >= until) {
				seen[t.Tour.ID] = true
				todo = append(todo, t.Tour.ID)
			}
		}
		found += len(todo)
		reportStep(ctx, read, found)
		for _, id := range todo {
			if sent >= max {
				break
			}
			n, err := b.tour(ctx, c, id, strconv.Itoa(player.ID), player.Name, max-sent, emit)
			sent += n
			if err != nil {
				return b.crawlFailed(err)
			}
			read++
			reportStep(ctx, read, found)
		}
		if answer.NextPage == nil {
			break
		}
	}
	return nil
}

// crawlFailed is err, but for a rate limit once the index has answered: its games stand.
func (b *Broadcasts) crawlFailed(err error) error {
	if b.Index != nil && errors.Is(err, ErrRateLimited) {
		return nil
	}
	return err
}

var tourID = regexp.MustCompile(`^[A-Za-z0-9]{8}$`)

// within says whether a tournament (its days, Unix milliseconds) was played between the years
// from and to, both included; 0 leaves an end open, and a tournament without dates is kept.
func within(dates []int64, from, to int) bool {
	if len(dates) == 0 || (from == 0 && to == 0) {
		return true
	}
	first := time.UnixMilli(dates[0]).UTC().Year()
	last := time.UnixMilli(dates[len(dates)-1]).UTC().Year()
	return (from == 0 || last >= from) && (to == 0 || first <= to)
}

func lastDate(d []int64) int64 {
	if len(d) == 0 {
		return 0
	}
	return d[len(d)-1]
}

// surname is the part of a FIDE name that broadcasts list players by: "Carlsen, Magnus" is
// Carlsen; "Gukesh D", with no comma, Gukesh.
func surname(name string) string {
	if i := strings.Index(name, ","); i > 0 {
		return strings.TrimSpace(name[:i])
	}
	if f := strings.Fields(name); len(f) > 0 {
		return f[0]
	}
	return name
}

// sameName compares two ways of writing a name, whatever the order of its parts, the commas and
// the case: "Carlsen, Magnus" is "Magnus Carlsen".
func sameName(a, b string) bool { return NameKey(a) != "" && NameKey(a) == NameKey(b) }

// tour emits the player's finished games in one tournament, newest round first, at most max; it
// answers how many it emitted. The tournament's player page lists their games; each is read on
// its own (a whole tournament's PGN is large and Lichess limits how often it is read).
func (b *Broadcasts) tour(ctx context.Context, c client, id, fideID, name string, max int, emit func(string) error) (int, error) {
	var entry struct {
		Games []struct {
			Round string `json:"round"`
			ID    string `json:"id"`
		} `json:"games"`
	}
	err := c.getJSON(ctx, b.Base+"/broadcast/"+id+"/players/"+url.PathEscape(fideID), &entry)
	if errors.Is(err, ErrNoSuchPlayer) {
		return 0, nil // not in this tournament (or it is gone)
	}
	if err != nil {
		return 0, err
	}
	sent := 0
	for k := len(entry.Games) - 1; k >= 0 && sent < max; k-- {
		g := entry.Games[k]
		if !gameID.MatchString(g.Round) || !gameID.MatchString(g.ID) {
			continue
		}
		// Filed already (its hash is its id, as pgn names a broadcast game): not read again.
		if Known(ctx, "broadcast:"+g.ID) {
			continue
		}
		resp, err := c.get(ctx, b.Base+"/api/study/"+g.Round+"/"+g.ID+".pgn", "application/x-chess-pgn")
		if errors.Is(err, ErrNoSuchPlayer) {
			continue // the game is gone
		}
		if err != nil {
			return sent, err
		}
		raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
		_ = resp.Body.Close()
		if err != nil {
			return sent, fmt.Errorf("reading Lichess's answer: %w", err)
		}
		text := withVariantTag(movesOnly(strings.TrimSpace(strings.ReplaceAll(string(raw), "\r\n", "\n"))))
		if !theirs(text, fideID, name) || !played(text) {
			continue
		}
		if err := emit(text); err != nil {
			return sent, err
		}
		sent++
	}
	return sent, nil
}

var gameID = regexp.MustCompile(`^[A-Za-z0-9]{8}$`)

const standardStart = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"

// shuffledStart is a Chess960 start: every piece on its back rank, every pawn on its own rank.
var shuffledStart = regexp.MustCompile(`^[rnbqk]{8}/p{8}/8/8/8/8/P{8}/[RNBQK]{8} `)

// variantOf is "standard", "chess960", or another variant's name, in lower case. Freestyle games
// are broadcast as Chess960, or without a Variant tag but from a shuffled start.
func variantOf(tags map[string]string) string {
	switch v := strings.ReplaceAll(strings.ToLower(tags["Variant"]), " ", ""); v {
	case "", "standard", "fromposition":
		if fen := tags["FEN"]; fen != "" && fen != standardStart && shuffledStart.MatchString(fen) {
			return "chess960"
		}
		return "standard"
	case "chess960", "fischerandom", "fischerrandom", "freestyle":
		return "chess960"
	default:
		return v
	}
}

// withVariantTag gives a Chess960 game without a Variant tag one, so it is read as Chess960.
func withVariantTag(text string) string {
	tags := tagsOf(text)
	if tags["Variant"] != "" || variantOf(tags) != "chess960" {
		return text
	}
	return "[Variant \"Chess960\"]\n" + text
}

func tagsOf(text string) map[string]string {
	tags := map[string]string{}
	for _, line := range strings.Split(text, "\n") {
		if m := tagLine.FindStringSubmatch(strings.TrimSpace(line)); m != nil {
			tags[m[1]] = m[2]
		}
	}
	return tags
}

var tagLine = regexp.MustCompile(`^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$`)

// theirs says whether a game is the player's, finished, and standard chess.
func theirs(text, fideID, name string) bool {
	tags := tagsOf(text)
	switch tags["Result"] {
	case "1-0", "0-1", "1/2-1/2":
	default:
		return false
	}
	// A knockout game never played (the match was decided) is broadcast with a move or none.
	if strings.EqualFold(tags["Termination"], "unplayed") {
		return false
	}
	// Freestyle (Chess960) games are kept; other variants are not.
	if v := variantOf(tags); v != "standard" && v != "chess960" {
		return false
	}
	for _, side := range []string{"White", "Black"} {
		if id := tags[side+"FideId"]; id != "" && id != "0" {
			if id == fideID {
				return true
			}
			continue
		}
		if sameName(tags[side], name) {
			return true
		}
	}
	return false
}

// played says whether a game, its comments gone, has a move: one with nothing but its result is
// a forfeit or a placeholder, no game.
func played(text string) bool {
	i := strings.Index(text, "\n\n")
	if i < 0 {
		return false
	}
	for _, f := range strings.Fields(text[i+2:]) {
		switch f {
		case "1-0", "0-1", "1/2-1/2", "*":
		default:
			return true
		}
	}
	return false
}

// movesOnly drops from a game's move text what is not the game: comments (engine evaluations,
// clocks, notes), {...}, which may run over lines and do not nest (a "{" inside one is text), and
// ";" to the end of its line; and side lines, (...), which may nest (the engine's suggestions).
// Line breaks are kept, and the tags are left as they are.
func movesOnly(text string) string {
	i := strings.Index(text, "\n\n")
	if i < 0 {
		return text
	}
	var b strings.Builder
	comment, line, side := false, false, 0 // inside {...}, inside a ";" comment, inside (...)
	for _, c := range text[i+2:] {
		switch {
		case line:
			if c == '\n' {
				line = false
				b.WriteRune(c)
			}
		case comment:
			if c == '}' {
				comment = false
			}
		case c == ';':
			line = true
		case c == '{':
			comment = true
			b.WriteByte(' ')
		case c == '(':
			side++
			b.WriteByte(' ')
		case c == ')' && side > 0:
			side--
		case side > 0:
			if c == '\n' {
				b.WriteRune(c)
			}
		default:
			b.WriteRune(c)
		}
	}
	var lines []string
	for _, l := range strings.Split(b.String(), "\n") {
		if l = strings.Join(strings.Fields(l), " "); l != "" {
			lines = append(lines, l)
		}
	}
	return text[:i] + "\n\n" + strings.Join(lines, "\n") + "\n"
}
