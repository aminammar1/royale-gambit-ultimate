package sites

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Flags answers the flag each Lichess account shows (its profile's "flag", such as "NO" or
// "GB-ENG"; "" when it shows none) for up to 300 usernames in one request. An account Lichess
// does not know (closed) answers "" too.
func (l *Lichess) Flags(ctx context.Context, usernames []string) (map[string]string, error) {
	if len(usernames) > 300 {
		return nil, fmt.Errorf("%d usernames: at most 300 a request", len(usernames))
	}
	c := client{userAgent: l.UserAgent, http: l.HTTP, wait: l.Wait, pause: time.Minute}
	resp, err := c.send(ctx, http.MethodPost, l.Base+"/api/users", "application/json", strings.Join(usernames, ","))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	var users []struct {
		ID      string `json:"id"`
		Profile struct {
			Flag string `json:"flag"`
		} `json:"profile"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 16<<20)).Decode(&users); err != nil {
		return nil, fmt.Errorf("reading the site's answer: %w", err)
	}
	out := make(map[string]string, len(usernames))
	for _, u := range usernames {
		out[strings.ToLower(u)] = ""
	}
	for _, u := range users {
		out[strings.ToLower(u.ID)] = u.Profile.Flag
	}
	return out, nil
}

// Country answers the country a Chess.com account shows, as the last part of its country URL
// (such as "US", or "XE" for England); "" when the account is unknown or shows none.
func (cc *ChessCom) Country(ctx context.Context, username string) (string, error) {
	c := client{userAgent: cc.UserAgent, http: cc.HTTP, wait: cc.Wait, pause: 10 * time.Second}
	var player struct {
		Country string `json:"country"`
	}
	err := c.getJSON(ctx, cc.Base+"/pub/player/"+url.PathEscape(strings.ToLower(username)), &player)
	if errors.Is(err, ErrNoSuchPlayer) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	return player.Country[strings.LastIndex(player.Country, "/")+1:], nil
}
