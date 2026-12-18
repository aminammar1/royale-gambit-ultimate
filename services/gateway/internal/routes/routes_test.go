package routes_test

import (
	"net/url"
	"testing"

	"github.com/aminammar1/royale-gambit-ultimate/services/gateway/internal/routes"
)

func TestLongestPrefixWinsOnSegmentBoundaries(t *testing.T) {
	a, _ := url.Parse("http://a")
	b, _ := url.Parse("http://b")
	table := routes.Table{
		{Prefix: "/v1/auth", Upstream: a},
		{Prefix: "/v1/auth/identities", Upstream: b, Auth: routes.Required},
	}
	cases := map[string]string{
		"/v1/auth":                    "http://a",
		"/v1/auth/guest":              "http://a",
		"/v1/auth/identities/lichess": "http://b",
		"/v1/authentic":               "",
	}
	for path, want := range cases {
		route, ok := table.Match(path)
		got := ""
		if ok {
			got = route.Upstream.String()
		}
		if got != want {
			t.Errorf("Match(%q) = %q, want %q", path, got, want)
		}
	}
}

func TestTheTableGuardsWhatNeedsGuarding(t *testing.T) {
	authProfile, _ := url.Parse("http://auth-profile:8081")
	analysis, _ := url.Parse("http://analysis:8084")
	games, _ := url.Parse("http://games:8085")
	puzzles, _ := url.Parse("http://puzzles:8086")
	review, _ := url.Parse("http://review:8087")
	table := routes.Build(routes.Upstreams{AuthProfile: authProfile, Analysis: analysis, Games: games, Puzzles: puzzles, Review: review})
	cases := []struct {
		path   string
		auth   routes.Auth
		signIn bool
	}{
		{"/v1/auth/guest", routes.Optional, true},
		{"/v1/auth/email/start", routes.Optional, true},
		{"/v1/auth/lichess/complete", routes.Optional, true},
		{"/v1/auth/refresh", routes.Optional, false},
		{"/v1/auth/identities/lichess", routes.Required, false},
		{"/v1/profile", routes.Required, false},
		{"/v1/account", routes.Required, false},
	}
	for _, c := range cases {
		r, ok := table.Match(c.path)
		if !ok || r.Auth != c.auth || r.SignIn != c.signIn || r.Upstream != authProfile {
			t.Errorf("%s: got %+v (found %v), want auth %v sign-in %v", c.path, r, ok, c.auth, c.signIn)
		}
	}
	// Batches are the review service's, which calls analysis directly: closed to the app.
	if r, ok := table.Match("/v1/analysis/batch"); !ok || r.Upstream != nil {
		t.Errorf("/v1/analysis/batch is open: %+v", r)
	}
	for _, path := range []string{"/v1/analysis/positions"} {
		r, ok := table.Match(path)
		if !ok || r.Upstream != analysis || r.Auth != routes.Required || r.SignIn || r.Timeout != routes.AnalysisTimeout {
			t.Errorf("%s: got %+v (found %v)", path, r, ok)
		}
	}
	// A player's games and imports: always theirs, so always a token.
	for _, path := range []string{"/v1/games", "/v1/games/0190e0c4-0000-7000-8000-000000000000", "/v1/collections", "/v1/collections/x", "/v1/imports", "/v1/imports/x",
		"/v1/explorer", "/v1/explorer/games/masters/abcdEFGH", "/v1/players/fide", "/v1/players/fide/1503014/photo"} {
		r, ok := table.Match(path)
		if !ok || r.Upstream != games || r.Auth != routes.Required || r.SignIn {
			t.Errorf("%s: got %+v (found %v)", path, r, ok)
		}
	}
	// A player's puzzle rating and attempts: a token always.
	for _, path := range []string{"/v1/puzzles/next", "/v1/puzzles/daily", "/v1/puzzles/abcde/attempts", "/v1/puzzles/me/history"} {
		r, ok := table.Match(path)
		if !ok || r.Upstream != puzzles || r.Auth != routes.Required || r.SignIn {
			t.Errorf("%s: got %+v (found %v)", path, r, ok)
		}
	}
	// A player's reviews: a token always; followed as events, so the default timeout.
	for _, path := range []string{"/v1/reviews", "/v1/reviews/0190e0c4-0000-7000-8000-000000000000", "/v1/reviews/x/job"} {
		r, ok := table.Match(path)
		if !ok || r.Upstream != review || r.Auth != routes.Required || r.SignIn || r.Timeout != 0 {
			t.Errorf("%s: got %+v (found %v)", path, r, ok)
		}
	}
	if r, _ := table.Match("/v1/games"); r.Timeout != routes.GamesTimeout {
		t.Errorf("deleting a large archive needs longer than the default: %v", r.Timeout)
	}
	if _, ok := table.Match("/v1/analysis-x"); ok {
		t.Error("prefixes match whole segments only")
	}
	if _, ok := table.Match("/.well-known/jwks.json"); ok {
		t.Error("the JWKS is for services, not for the public")
	}
}
