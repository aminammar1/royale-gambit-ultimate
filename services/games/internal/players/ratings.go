package players

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// Rating is an account's rating at one speed, as its site shows it (contract: AccountRatings).
type Rating struct {
	Speed       string `json:"speed"`
	Rating      int    `json:"rating"`
	Games       int    `json:"games"`
	Best        *int   `json:"best"`
	Provisional bool   `json:"provisional"`
}

// RatingPoint is the rating at the end of a day it changed.
type RatingPoint struct {
	Date   string `json:"date"`
	Rating int    `json:"rating"`
}

// History is one speed's rating over time, oldest first.
type History struct {
	Speed  string        `json:"speed"`
	Points []RatingPoint `json:"points"`
}

// Ratings is what Ratings answers.
type Ratings struct {
	Site     string    `json:"site"`
	Username string    `json:"username"`
	Ratings  []Rating  `json:"ratings"`
	History  []History `json:"history"`
}

const (
	ratingsTTL = time.Hour
	maxPoints  = 1000
)

// The rating pools, in this order: the speeds, then Chess960, rated apart whatever its clock, then
// puzzles (Lichess only: Chess.com gives its highest and lowest puzzle rating, not its current one).
var speeds = []string{"bullet", "blitz", "rapid", "classical", "correspondence", "chess960", "puzzle"}

// Ratings reads an account's ratings at each speed it has played on its site; Lichess also gives
// their history. ErrNotFound for an unknown site or account.
func (d *Directory) Ratings(ctx context.Context, site, name string) (Ratings, error) {
	if !username.MatchString(name) {
		return Ratings{}, ErrNotFound
	}
	lower := strings.ToLower(name)
	switch site {
	case "lichess":
		return d.lichessRatings(ctx, lower)
	case "chesscom":
		return d.chessComRatings(ctx, name, lower)
	}
	return Ratings{}, ErrNotFound
}

func (d *Directory) lichessRatings(ctx context.Context, lower string) (Ratings, error) {
	var user struct {
		Username string
		Perfs    map[string]struct {
			Games  int
			Rating int
			Prov   bool
		}
	}
	if err := d.cachedJSON(ctx, "players:v1:lichess-user:"+lower, ratingsTTL, d.Lichess+"/api/user/"+lower, &user); err != nil {
		return Ratings{}, err
	}
	var raw []struct {
		Name   string
		Points [][4]int // year, month from 0, day, rating
	}
	if err := d.cachedJSON(ctx, "players:v1:lichess-history:"+lower, ratingsTTL,
		d.Lichess+"/api/user/"+lower+"/rating-history", &raw); err != nil {
		return Ratings{}, err
	}
	out := Ratings{Site: "lichess", Username: user.Username, Ratings: []Rating{}, History: []History{}}
	best := map[string]int{}
	for _, speed := range speeds {
		for _, h := range raw {
			if !strings.EqualFold(h.Name, speed) || len(h.Points) == 0 {
				continue
			}
			pts := make([]RatingPoint, 0, len(h.Points))
			for _, p := range h.Points {
				pts = append(pts, RatingPoint{Date: fmt.Sprintf("%04d-%02d-%02d", p[0], p[1]+1, p[2]), Rating: p[3]})
				best[speed] = max(best[speed], p[3])
			}
			if len(pts) > maxPoints {
				pts = pts[len(pts)-maxPoints:]
			}
			out.History = append(out.History, History{Speed: speed, Points: pts})
		}
		p, ok := user.Perfs[speed]
		if !ok || p.Games == 0 {
			continue
		}
		r := Rating{Speed: speed, Rating: p.Rating, Games: p.Games, Provisional: p.Prov}
		if b, ok := best[speed]; ok {
			r.Best = &b
		}
		out.Ratings = append(out.Ratings, r)
	}
	return out, nil
}

func (d *Directory) chessComRatings(ctx context.Context, name, lower string) (Ratings, error) {
	type stat struct {
		Last   *struct{ Rating int }
		Best   *struct{ Rating int }
		Record struct{ Win, Loss, Draw int }
	}
	// Read only these: other keys hold numbers ("fide": 0), not stats.
	var stats struct {
		Bullet *stat `json:"chess_bullet"`
		Blitz  *stat `json:"chess_blitz"`
		Rapid  *stat `json:"chess_rapid"`
		Daily  *stat `json:"chess_daily"`
		C960   *stat `json:"chess960_daily"`
	}
	if err := d.cachedJSON(ctx, "players:v1:chesscom-stats:"+lower, ratingsTTL,
		d.ChessCom+"/pub/player/"+lower+"/stats", &stats); err != nil {
		return Ratings{}, err
	}
	out := Ratings{Site: "chesscom", Username: name, Ratings: []Rating{}, History: []History{}}
	// Chess.com has no classical speed; its daily games are correspondence.
	for _, k := range []struct {
		s     *stat
		speed string
	}{
		{stats.Bullet, "bullet"}, {stats.Blitz, "blitz"}, {stats.Rapid, "rapid"}, {stats.Daily, "correspondence"},
		{stats.C960, "chess960"},
	} {
		s := k.s
		if s == nil || s.Last == nil || s.Record.Win+s.Record.Loss+s.Record.Draw == 0 {
			continue
		}
		r := Rating{Speed: k.speed, Rating: s.Last.Rating, Games: s.Record.Win + s.Record.Loss + s.Record.Draw}
		if s.Best != nil {
			b := s.Best.Rating
			r.Best = &b
		}
		out.Ratings = append(out.Ratings, r)
	}
	return out, nil
}
