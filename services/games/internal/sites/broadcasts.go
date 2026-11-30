package sites

import (
	"bufio"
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
// their surname are searched, newest first, and each tournament's PGN is kept only for the games
// whose WhiteFideId or BlackFideId is the player's (or, in a game without ids, whose name is
// theirs). Unfinished games are left out, and so are engine and clock comments: only the moves
// are kept.
type Broadcasts struct {
	Base      string
	UserAgent string
	HTTP      *http.Client
	Wait      func(context.Context, time.Duration) error
	// Pages is how many pages of search results (24 tournaments each) are read; 10 when 0.
	Pages int
}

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
		pages = 10
	}
	seen := map[string]bool{}
	sent, read, found := 0, 0, 0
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
			return err
		}
		// Newest tournament first, whatever order the search gives.
		tours := answer.Results
		sort.SliceStable(tours, func(i, j int) bool { return lastDate(tours[i].Tour.Dates) > lastDate(tours[j].Tour.Dates) })
		var todo []string
		for _, t := range tours {
			if tourID.MatchString(t.Tour.ID) && !seen[t.Tour.ID] {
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
				return err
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

var tourID = regexp.MustCompile(`^[A-Za-z0-9]{8}$`)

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
func sameName(a, b string) bool {
	words := func(s string) string {
		f := strings.Fields(strings.ToLower(strings.NewReplacer(",", " ", ".", " ").Replace(s)))
		sort.Strings(f)
		return strings.Join(f, " ")
	}
	return words(a) != "" && words(a) == words(b)
}

// tour reads one tournament's PGN and emits the player's finished games, at most max; it answers
// how many it emitted.
func (b *Broadcasts) tour(ctx context.Context, c client, id, fideID, name string, max int, emit func(string) error) (int, error) {
	resp, err := c.get(ctx, b.Base+"/api/broadcast/"+id+".pgn", "application/x-chess-pgn")
	if err != nil {
		if errors.Is(err, ErrNoSuchPlayer) {
			return 0, nil // the tournament is gone: nothing to read
		}
		return 0, err
	}
	defer resp.Body.Close()
	sent := 0
	err = eachGame(io.LimitReader(resp.Body, 64<<20), func(text string) error {
		if sent >= max {
			return errEnough
		}
		if !theirs(text, fideID, name) {
			return nil
		}
		if err := emit(movesOnly(text)); err != nil {
			return err
		}
		sent++
		return nil
	})
	if errors.Is(err, errEnough) {
		err = nil
	}
	return sent, err
}

// errEnough stops reading a tournament once it gave all the games wanted.
var errEnough = errors.New("enough games")

var tagLine = regexp.MustCompile(`^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$`)

// theirs says whether a game is the player's and finished.
func theirs(text, fideID, name string) bool {
	tags := map[string]string{}
	for _, line := range strings.Split(text, "\n") {
		if m := tagLine.FindStringSubmatch(strings.TrimSpace(line)); m != nil {
			tags[m[1]] = m[2]
		}
	}
	switch tags["Result"] {
	case "1-0", "0-1", "1/2-1/2":
	default:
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

// eachGame splits a PGN text into games: a game starts at a tag line that follows move text,
// outside any comment ({...} may run over several lines and hold lines that start with "[",
// such as "[%clk 1:00:00]"; a ";" comment runs to the end of its line).
func eachGame(r io.Reader, fn func(string) error) error {
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 64*1024), 4*1024*1024)
	var cur strings.Builder
	moves := false
	depth := 0 // inside how many {...} comments the text is
	flush := func() error {
		text := strings.TrimSpace(cur.String())
		cur.Reset()
		moves = false
		if text == "" {
			return nil
		}
		return fn(text)
	}
	for sc.Scan() {
		line := sc.Text()
		trimmed := strings.TrimSpace(line)
		isTag := depth == 0 && tagLine.MatchString(trimmed)
		if isTag && moves {
			if err := flush(); err != nil {
				return err
			}
		}
		if !isTag && trimmed != "" {
			moves = true
			depth = commentDepth(line, depth)
		}
		cur.WriteString(line)
		cur.WriteByte('\n')
	}
	if err := sc.Err(); err != nil {
		return fmt.Errorf("reading Lichess's answer: %w", err)
	}
	return flush()
}

// commentDepth follows the {...} comments through one line of move text, from depth.
func commentDepth(line string, depth int) int {
	for _, c := range line {
		switch {
		case depth == 0 && c == ';':
			return 0 // the rest of the line is a comment
		case c == '{':
			depth++
		case c == '}' && depth > 0:
			depth--
		}
	}
	return depth
}

// movesOnly drops the comments from a game's move text (engine evaluations, clocks, notes):
// {...}, which may run over lines, and ";" to the end of its line. Line breaks are kept, and
// the tags are left as they are.
func movesOnly(text string) string {
	i := strings.Index(text, "\n\n")
	if i < 0 {
		return text
	}
	var b strings.Builder
	depth, line := 0, false
	for _, c := range text[i+2:] {
		switch {
		case line:
			if c == '\n' {
				line = false
				b.WriteRune(c)
			}
		case depth == 0 && c == ';':
			line = true
		case c == '{':
			depth++
			b.WriteByte(' ')
		case c == '}' && depth > 0:
			depth--
		case depth > 0:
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
