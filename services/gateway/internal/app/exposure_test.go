package app_test

import (
	"io"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/aminammar1/royale-gambit-ultimate/services/gateway/internal/app"
	"github.com/aminammar1/royale-gambit-ultimate/services/gateway/internal/routes"
)

func TestAClosedPathNeverReachesTheService(t *testing.T) {
	up := newUpstream(t, okJSON)
	u, _ := url.Parse(up.URL)
	gw := startGateway(t, app.Options{Routes: routes.Table{
		{Prefix: "/v1/analysis", Upstream: u},
		{Prefix: "/v1/analysis/batch"},
	}})

	for _, path := range []string{"/v1/analysis/batch", "/v1/analysis/batch/x"} {
		resp, err := http.Post(gw.URL+path, "application/json", strings.NewReader("{}"))
		if err != nil {
			t.Fatal(err)
		}
		assertProblem(t, resp, http.StatusNotFound)
	}
	if resp := get(t, gw.URL+"/v1/analysis/positions", ""); resp.StatusCode != http.StatusAccepted {
		t.Fatalf("an open path next to it: status %d", resp.StatusCode)
	}
	if up.hits.Load() != 1 {
		t.Fatalf("service saw %d calls, want 1", up.hits.Load())
	}
}

func TestABodyOverTheRouteLimitIsRefused(t *testing.T) {
	up := newUpstream(t, okJSON)
	u, _ := url.Parse(up.URL)
	gw := startGateway(t, app.Options{Routes: routes.Table{
		{Prefix: "/v1/profile", Upstream: u, MaxBody: 10},
		{Prefix: "/v1/games", Upstream: u},
	}})

	// Announced too large: refused before the service is called.
	resp, err := http.Post(gw.URL+"/v1/profile", "application/json", strings.NewReader(strings.Repeat("x", 11)))
	if err != nil {
		t.Fatal(err)
	}
	assertProblem(t, resp, http.StatusRequestEntityTooLarge)

	// Sent without a length (chunked): cut at the limit.
	req, _ := http.NewRequest(http.MethodPost, gw.URL+"/v1/profile", io.MultiReader(strings.NewReader(strings.Repeat("x", 64))))
	req.ContentLength = -1
	if resp, err = http.DefaultClient.Do(req); err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != http.StatusRequestEntityTooLarge {
		t.Fatalf("chunked body over the limit: status %d, want 413", resp.StatusCode)
	}
	resp.Body.Close()

	// Within the limit, and the default limit elsewhere.
	if resp, err = http.Post(gw.URL+"/v1/profile", "application/json", strings.NewReader("{}")); err != nil || resp.StatusCode != http.StatusAccepted {
		t.Fatalf("small body: %v %v", resp.StatusCode, err)
	}
	if resp, err = http.Post(gw.URL+"/v1/games", "application/json", strings.NewReader(strings.Repeat("x", routes.DefaultMaxBody+1))); err != nil {
		t.Fatal(err)
	}
	assertProblem(t, resp, http.StatusRequestEntityTooLarge)
}

func TestMetricsAreHiddenFromATrustedProxy(t *testing.T) {
	direct := startGateway(t, app.Options{})
	if resp := get(t, direct.URL+"/metrics", ""); resp.StatusCode != http.StatusOK {
		t.Fatalf("metrics with no proxy named: status %d", resp.StatusCode)
	}
	behindProxy := startGateway(t, app.Options{TrustedProxies: []string{"127.0.0.1/32"}})
	assertProblem(t, get(t, behindProxy.URL+"/metrics", ""), http.StatusNotFound)
}
