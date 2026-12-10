// Package app wires the gateway: its own health and metrics routes, then the steps every
// proxied request goes through, in this order:
//
//	route → address budget → token check → account budget → forward
//
// The address budget comes before the token check on purpose: a refused token costs an
// RSA verification, and refusals must not be free.
package app

import (
	"log/slog"
	"net/http"
	"net/netip"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"go.opentelemetry.io/contrib/instrumentation/github.com/gin-gonic/gin/otelgin"

	"github.com/aminammar1/royale-gambit-ultimate/services/gateway/internal/auth"
	"github.com/aminammar1/royale-gambit-ultimate/services/gateway/internal/httpx"
	"github.com/aminammar1/royale-gambit-ultimate/services/gateway/internal/limit"
	"github.com/aminammar1/royale-gambit-ultimate/services/gateway/internal/proxy"
	"github.com/aminammar1/royale-gambit-ultimate/services/gateway/internal/routes"
)

// TokenVerifier checks a bearer token; *auth.Verifier is the real one.
type TokenVerifier interface {
	Verify(raw string) (auth.Claims, error)
}

// Options is what the gateway is built from. Zero values get safe defaults.
type Options struct {
	Service         string
	Log             *slog.Logger
	Routes          routes.Table
	Verifier        TokenVerifier
	Limiter         *limit.Limiter // nil: no rate limits (tests that are not about them)
	Limits          limit.Limits
	CORSOrigins     []string
	UpstreamTimeout time.Duration
	// TrustedProxies are the peers whose X-Forwarded-For names the client (CIDRs); none by
	// default. Only for a proxy that replaces the header, such as Tailscale Funnel.
	TrustedProxies []string
}

// Keys for values the steps hand to each other through the gin context.
const (
	routeKey  = "route"
	claimsKey = "claims"
)

// New returns the gateway router.
func New(opts Options) *gin.Engine {
	if opts.UpstreamTimeout == 0 {
		opts.UpstreamTimeout = 10 * time.Second
	}
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	// Unless a proxy is named, the client's address is the TCP peer: without this gin would
	// let any caller pick its own IP. config.Load has checked the CIDRs.
	_ = r.SetTrustedProxies(opts.TrustedProxies)
	r.HandleMethodNotAllowed = true
	r.Use(otelgin.Middleware(opts.Service), httpx.RequestID(), httpx.Observe(opts.Log), httpx.Recover(opts.Log),
		cors(opts.CORSOrigins))

	ok := func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"status": "ok"}) }
	r.GET("/health/live", ok)
	r.GET("/health/ready", ok)
	r.GET("/metrics", hideFromProxies(opts.TrustedProxies), gin.WrapH(promhttp.Handler()))

	budgets := newRateLimit(opts.Limiter, opts.Limits, opts.Log)
	fwd := proxy.New(opts.Routes, opts.UpstreamTimeout, opts.Log)
	// Everything that is not one of our own routes is a candidate for forwarding.
	r.NoRoute(route(opts.Routes), budgets.perAddress, authenticate(opts.Verifier), budgets.perAccount,
		func(c *gin.Context) { fwd.Forward(c.Writer, c.Request, c.MustGet(routeKey).(routes.Route)) })
	r.NoMethod(func(c *gin.Context) {
		httpx.WriteProblem(c, http.StatusMethodNotAllowed, "method not allowed on this route")
	})
	return r
}

// hideFromProxies answers 404 to a request that came through a trusted proxy: the test
// server's Funnel publishes the gateway to the internet, and its metrics are for us only.
func hideFromProxies(trusted []string) gin.HandlerFunc {
	var prefixes []netip.Prefix
	for _, cidr := range trusted {
		if p, err := netip.ParsePrefix(cidr); err == nil {
			prefixes = append(prefixes, p)
		}
	}
	return func(c *gin.Context) {
		if peer, err := netip.ParseAddr(c.RemoteIP()); err == nil {
			for _, p := range prefixes {
				if p.Contains(peer.Unmap()) {
					httpx.WriteProblem(c, http.StatusNotFound, "no such route")
					return
				}
			}
		}
		c.Next()
	}
}
