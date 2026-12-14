// Package players looks players up for the Library: FIDE-rated players in Lichess's copy of
// FIDE's list (with the photos Lichess keeps, and their credits), and Chess.com accounts'
// pictures. Pictures are fetched here and handed to the app, so the app never contacts those
// sites itself; they are fetched only from the image hosts the sites' own answers name, never
// from a URL a request gives. Everything is cached: it can always be fetched again (ADR-06).
package players

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

var (
	// ErrNotFound: no such player, or no picture of them.
	ErrNotFound = errors.New("not found")
	// ErrUnavailable: the directory or the picture host did not answer.
	ErrUnavailable = errors.New("players unavailable")
)

// Cache keeps answers; a miss or a failure just means asking again.
type Cache interface {
	Get(ctx context.Context, key string) ([]byte, bool)
	Set(ctx context.Context, key string, value []byte, ttl time.Duration)
}

// Directory asks Lichess and Chess.com.
type Directory struct {
	Lichess   string // lichess.org
	ChessCom  string // api.chess.com
	UserAgent string
	HTTP      *http.Client
	Cache     Cache
	// ImageHosts are the hosts a picture may come from; the sites' own when nil.
	ImageHosts map[string]bool
}

var defaultImageHosts = map[string]bool{"image.lichess.org": true, "images.chesscomfiles.com": true}

// Photo says there is a photo, and who took it.
type Photo struct {
	Credit *string `json:"credit"`
}

// FidePlayer is a player in FIDE's list (contract: FidePlayer).
type FidePlayer struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	Title      *string `json:"title"`
	Federation *string `json:"federation"`
	Year       *int    `json:"year"`
	Standard   *int    `json:"standard"`
	Rapid      *int    `json:"rapid"`
	Blitz      *int    `json:"blitz"`
	Photo      *Photo  `json:"photo"`
	small      string
	medium     string
}

// fidePlayer is Lichess's answer.
type fidePlayer struct {
	ID         int     `json:"id"`
	Name       string  `json:"name"`
	Title      *string `json:"title"`
	Federation *string `json:"federation"`
	Year       *int    `json:"year"`
	Standard   *int    `json:"standard"`
	Rapid      *int    `json:"rapid"`
	Blitz      *int    `json:"blitz"`
	Photo      *struct {
		Small  string  `json:"small"`
		Medium string  `json:"medium"`
		Credit *string `json:"credit"`
	} `json:"photo"`
}

func (p fidePlayer) public() FidePlayer {
	out := FidePlayer{ID: strconv.Itoa(p.ID), Name: p.Name, Title: p.Title, Federation: p.Federation, Year: p.Year,
		Standard: p.Standard, Rapid: p.Rapid, Blitz: p.Blitz}
	if p.Photo != nil && p.Photo.Small != "" {
		credit := p.Photo.Credit
		if credit != nil && strings.TrimSpace(*credit) == "" {
			credit = nil
		}
		out.Photo = &Photo{Credit: credit}
		out.small, out.medium = p.Photo.Small, p.Photo.Medium
	}
	return out
}

const (
	playerTTL = 24 * time.Hour
	imageTTL  = 7 * 24 * time.Hour
	maxImage  = 2 << 20
)

// SearchFide finds up to 10 players whose name holds q.
func (d *Directory) SearchFide(ctx context.Context, q string) ([]FidePlayer, error) {
	key := "players:v1:fide-search:" + strings.ToLower(q)
	var found []fidePlayer
	if err := d.cachedJSON(ctx, key, playerTTL, d.Lichess+"/api/fide/player?"+url.Values{"q": {q}}.Encode(), &found); err != nil {
		return nil, err
	}
	out := []FidePlayer{}
	for _, p := range found {
		if len(out) == 10 {
			break
		}
		if p.ID > 0 && p.Name != "" {
			out = append(out, p.public())
		}
	}
	return out, nil
}

var fideID = regexp.MustCompile(`^[0-9]{1,10}$`)

// Fide finds one player by FIDE id.
func (d *Directory) Fide(ctx context.Context, id string) (FidePlayer, error) {
	if !fideID.MatchString(id) {
		return FidePlayer{}, ErrNotFound
	}
	var p fidePlayer
	if err := d.cachedJSON(ctx, "players:v1:fide:"+id, playerTTL, d.Lichess+"/api/fide/player/"+id, &p); err != nil {
		return FidePlayer{}, err
	}
	if p.ID <= 0 {
		return FidePlayer{}, ErrNotFound
	}
	return p.public(), nil
}

// Federation answers a FIDE player's federation ("NOR"); "" when FIDE knows no such player or
// none is given. Any other failure is an error, so the caller can ask again later.
func (d *Directory) Federation(ctx context.Context, id string) (string, error) {
	p, err := d.Fide(ctx, id)
	switch {
	case errors.Is(err, ErrNotFound):
		return "", nil
	case err != nil:
		return "", err
	case p.Federation == nil:
		return "", nil
	}
	return *p.Federation, nil
}

// Image is a picture and its media type.
type Image struct {
	Type  string
	Bytes []byte
}

// FidePhoto is a FIDE player's photo, small (100×100) or medium (500×500).
func (d *Directory) FidePhoto(ctx context.Context, id, size string) (Image, error) {
	p, err := d.Fide(ctx, id)
	if err != nil {
		return Image{}, err
	}
	src := p.small
	if size == "medium" && p.medium != "" {
		src = p.medium
	}
	if src == "" {
		return Image{}, ErrNotFound
	}
	return d.image(ctx, "players:v1:fide-photo:"+id+":"+size, src)
}

var username = regexp.MustCompile(`^[A-Za-z0-9_-]{2,30}$`)

// ChessComAvatar is a Chess.com account's picture; ErrNotFound when it has none.
func (d *Directory) ChessComAvatar(ctx context.Context, name string) (Image, error) {
	if !username.MatchString(name) {
		return Image{}, ErrNotFound
	}
	name = strings.ToLower(name)
	var profile struct {
		Avatar string `json:"avatar"`
	}
	if err := d.cachedJSON(ctx, "players:v1:chesscom:"+name, playerTTL, d.ChessCom+"/pub/player/"+name, &profile); err != nil {
		return Image{}, err
	}
	if profile.Avatar == "" {
		return Image{}, ErrNotFound
	}
	return d.image(ctx, "players:v1:chesscom-avatar:"+name, profile.Avatar)
}

// Account is a Lichess or Chess.com account (contract: Account).
type Account struct {
	Site     string  `json:"site"`
	Username string  `json:"username"`
	Title    *string `json:"title"`
	Name     *string `json:"name"`
}

// Accounts previews the accounts a username may name: the Chess.com account named exactly q,
// then at most 3 Lichess accounts whose username starts with q, the exact one first, then titled
// ones (bots left out). A site that does not answer is left out; ErrUnavailable when neither does.
func (d *Directory) Accounts(ctx context.Context, q string) ([]Account, error) {
	if len(q) < 3 || !username.MatchString(q) {
		return nil, ErrNotFound
	}
	lower := strings.ToLower(q)
	var (
		cc   struct{ Username, Name, Title string }
		auto struct {
			Result []struct{ Name, Title string }
		}
		ccErr, liErr error
		wg           sync.WaitGroup
	)
	wg.Add(2)
	go func() {
		defer wg.Done()
		ccErr = d.cachedJSON(ctx, "players:v1:chesscom:"+lower, playerTTL, d.ChessCom+"/pub/player/"+lower, &cc)
	}()
	go func() {
		defer wg.Done()
		liErr = d.cachedJSON(ctx, "players:v1:lichess-accounts:"+lower, time.Hour,
			d.Lichess+"/api/player/autocomplete?"+url.Values{"term": {lower}, "object": {"true"}, "nb": {"12"}}.Encode(), &auto)
	}()
	wg.Wait()
	failed := func(err error) bool { return err != nil && !errors.Is(err, ErrNotFound) }
	if failed(ccErr) && failed(liErr) {
		return nil, ccErr
	}
	out := []Account{}
	if ccErr == nil && username.MatchString(cc.Username) {
		out = append(out, Account{Site: "chesscom", Username: cc.Username, Title: nonEmpty(cc.Title), Name: nonEmpty(cc.Name)})
	}
	if liErr == nil {
		li := auto.Result
		rank := func(i int) int {
			switch {
			case strings.EqualFold(li[i].Name, q):
				return 0
			case li[i].Title != "":
				return 1
			}
			return 2
		}
		sort.SliceStable(li, func(i, j int) bool { return rank(i) < rank(j) })
		n := 0
		for _, a := range li {
			if n == 3 {
				break
			}
			if a.Title == "BOT" || !username.MatchString(a.Name) {
				continue
			}
			out = append(out, Account{Site: "lichess", Username: a.Name, Title: nonEmpty(a.Title)})
			n++
		}
	}
	return out, nil
}

func nonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// cachedJSON reads key from the cache, or fetches rawURL and keeps its body for ttl.
func (d *Directory) cachedJSON(ctx context.Context, key string, ttl time.Duration, rawURL string, v any) error {
	if d.Cache != nil {
		if b, ok := d.Cache.Get(ctx, key); ok && json.Unmarshal(b, v) == nil {
			return nil
		}
	}
	body, _, err := d.fetch(ctx, rawURL, "application/json", 1<<20)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(body, v); err != nil {
		return fmt.Errorf("%w: unreadable answer", ErrUnavailable)
	}
	if d.Cache != nil {
		d.Cache.Set(ctx, key, body, ttl)
	}
	return nil
}

// image fetches a picture from one of the allowed hosts, through the cache.
func (d *Directory) image(ctx context.Context, key, src string) (Image, error) {
	if d.Cache != nil {
		if b, ok := d.Cache.Get(ctx, key); ok {
			if i := bytes.IndexByte(b, '\n'); i > 0 {
				return Image{Type: string(b[:i]), Bytes: b[i+1:]}, nil
			}
		}
	}
	u, err := url.Parse(src)
	hosts := d.ImageHosts
	if hosts == nil {
		hosts = defaultImageHosts
	}
	if err != nil || !hosts[u.Host] || (u.Scheme != "https" && d.ImageHosts == nil) {
		return Image{}, ErrNotFound
	}
	body, kind, err := d.fetch(ctx, src, "image/*", maxImage)
	if err != nil {
		return Image{}, err
	}
	kind = strings.TrimSpace(strings.Split(kind, ";")[0])
	switch kind {
	case "image/webp", "image/jpeg", "image/png", "image/gif":
	default:
		kind = http.DetectContentType(body)
		if !strings.HasPrefix(kind, "image/") {
			return Image{}, fmt.Errorf("%w: not a picture", ErrUnavailable)
		}
	}
	if d.Cache != nil {
		d.Cache.Set(ctx, key, append([]byte(kind+"\n"), body...), imageTTL)
	}
	return Image{Type: kind, Bytes: body}, nil
}

// allowedHost says whether u is one of the sites or their image hosts.
func (d *Directory) allowedHost(u *url.URL) bool {
	hosts := d.ImageHosts
	if hosts == nil {
		hosts = defaultImageHosts
	}
	if hosts[u.Host] {
		return true
	}
	for _, base := range []string{d.Lichess, d.ChessCom} {
		if b, err := url.Parse(base); err == nil && b.Host == u.Host {
			return true
		}
	}
	return false
}

func (d *Directory) fetch(ctx context.Context, rawURL, accept string, limit int64) ([]byte, string, error) {
	hc := d.HTTP
	if hc == nil {
		hc = &http.Client{Timeout: 10 * time.Second}
	}
	// A redirect is followed only to the sites themselves or their image hosts.
	allowed := d.allowedHost
	c := *hc
	c.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if len(via) >= 3 || !allowed(req.URL) {
			return fmt.Errorf("%w: redirected off the sites", ErrUnavailable)
		}
		return nil
	}
	hc = &c
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, "", err
	}
	req.Header.Set("User-Agent", d.UserAgent)
	req.Header.Set("Accept", accept)
	resp, err := hc.Do(req)
	if err != nil {
		return nil, "", fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusNotFound:
		return nil, "", ErrNotFound
	case resp.StatusCode != http.StatusOK:
		return nil, "", fmt.Errorf("%w: %s", ErrUnavailable, resp.Status)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, "", fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	if int64(len(body)) > limit {
		return nil, "", fmt.Errorf("%w: too large", ErrUnavailable)
	}
	return body, resp.Header.Get("Content-Type"), nil
}
