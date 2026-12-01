package sites

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/klauspost/compress/zstd"
)

// OTBGame is one finished over-the-board game from Lichess's broadcast database, its comments
// gone.
type OTBGame struct {
	ID        string // the broadcast game's id, as pgn hashes it ("broadcast:<id>")
	Month     string // YYYY-MM, the file it came from
	White     string
	Black     string
	WhiteFide string // "" when the game does not say
	BlackFide string
	Played    time.Time // the game's day, else the first of its month
	Variant   string    // "standard", or the variant ("chess960" for Freestyle)
	PGN       string
}

// BroadcastDB reads database.lichess.org's monthly files of every game Lichess broadcast
// (CC BY-SA 4.0), one zstd-compressed PGN a month since 2020.
type BroadcastDB struct {
	Base      string // https://database.lichess.org
	UserAgent string
	HTTP      *http.Client
}

var monthFile = regexp.MustCompile(`/broadcast/lichess_db_broadcast_(\d{4}-\d{2})\.pgn\.zst$`)

func (d *BroadcastDB) client() client {
	hc := d.HTTP
	if hc == nil {
		hc = &http.Client{} // a month is tens of MB: no overall timeout, the context ends it
	}
	return client{userAgent: d.UserAgent, http: hc, wait: Sleep, pause: time.Minute}
}

// Months lists the months the database has, oldest first.
func (d *BroadcastDB) Months(ctx context.Context) ([]string, error) {
	resp, err := d.client().get(ctx, d.Base+"/broadcast/list.txt", "text/plain")
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	var months []string
	sc := bufio.NewScanner(io.LimitReader(resp.Body, 1<<20))
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		// Only the database's own files: never a URL the list points elsewhere.
		if m := monthFile.FindStringSubmatch(line); m != nil && line == d.Base+m[0] {
			months = append(months, m[1])
		}
	}
	sort.Strings(months)
	return months, sc.Err()
}

// Read emits the month's finished, played games: knockout games never played and forfeits
// without a move are left out, as an import leaves them out.
func (d *BroadcastDB) Read(ctx context.Context, month string, emit func(OTBGame) error) error {
	if _, err := time.Parse("2006-01", month); err != nil {
		return fmt.Errorf("month %q: %w", month, err)
	}
	resp, err := d.client().get(ctx, d.Base+"/broadcast/lichess_db_broadcast_"+month+".pgn.zst", "application/zstd")
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	dec, err := zstd.NewReader(resp.Body)
	if err != nil {
		return err
	}
	defer dec.Close()
	r := bufio.NewReaderSize(dec, 1<<16)
	var game strings.Builder
	flush := func() error {
		text := strings.TrimSpace(game.String())
		game.Reset()
		if text == "" {
			return nil
		}
		g, ok := otbGame(movesOnly(text), month)
		if !ok {
			return nil
		}
		return emit(g)
	}
	for {
		line, err := r.ReadString('\n')
		line = strings.TrimRight(line, "\r\n")
		// A game starts at its [Event tag; what comes before belongs to the one before.
		if strings.HasPrefix(line, "[Event ") {
			if ferr := flush(); ferr != nil {
				return ferr
			}
		}
		if game.Len() < 4<<20 {
			game.WriteString(line)
			game.WriteByte('\n')
		}
		if err == io.EOF {
			return flush()
		}
		if err != nil {
			return fmt.Errorf("reading the broadcast database: %w", err)
		}
	}
}

// otbGame reads a game's tags; false when it is not a finished, played game with a broadcast id.
func otbGame(text, month string) (OTBGame, bool) {
	tags := map[string]string{}
	for _, line := range strings.Split(text, "\n") {
		if m := tagLine.FindStringSubmatch(strings.TrimSpace(line)); m != nil {
			tags[m[1]] = m[2]
		}
	}
	switch tags["Result"] {
	case "1-0", "0-1", "1/2-1/2":
	default:
		return OTBGame{}, false
	}
	if strings.EqualFold(tags["Termination"], "unplayed") || !played(text) {
		return OTBGame{}, false
	}
	u, err := url.Parse(tags["GameURL"])
	if err != nil {
		return OTBGame{}, false
	}
	parts := strings.Split(strings.Trim(u.Path, "/"), "/")
	if len(parts) != 5 || parts[0] != "broadcast" || !gameID.MatchString(parts[4]) {
		return OTBGame{}, false
	}
	variant := strings.ToLower(tags["Variant"])
	if variant == "" {
		variant = "standard"
	}
	// Freestyle games may come without a Variant tag but from a shuffled start.
	if fen := tags["FEN"]; variant == "standard" && fen != "" && fen != standardStart {
		variant = "chess960"
	}
	fide := func(id string) string {
		if id == "0" {
			return ""
		}
		return id
	}
	day, err := time.Parse("2006.01.02", tags["Date"])
	if err != nil {
		day, err = time.Parse("2006.01.02", tags["UTCDate"])
	}
	if err != nil {
		day, _ = time.Parse("2006-01", month)
	}
	return OTBGame{
		ID: parts[4], Month: month, White: tags["White"], Black: tags["Black"],
		WhiteFide: fide(tags["WhiteFideId"]), BlackFide: fide(tags["BlackFideId"]),
		Played: day, Variant: variant, PGN: text,
	}, true
}

// NameKey is a name as sameName compares it: its words in lower case, in order, so "Carlsen,
// Magnus" and "Magnus Carlsen" have the same key.
func NameKey(s string) string {
	f := strings.Fields(strings.ToLower(strings.NewReplacer(",", " ", ".", " ").Replace(s)))
	sort.Strings(f)
	return strings.Join(f, " ")
}
