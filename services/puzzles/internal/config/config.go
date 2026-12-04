// Package config reads the service configuration from environment variables only (12-factor).
package config

import (
	"errors"
	"fmt"
	"os"
)

// Config is everything the service needs at start-up.
type Config struct {
	ServiceName string
	Port        string
	DatabaseURL string
	RabbitURL   string
	// JWKSURL and Issuer check the tokens auth-profile signs, as the gateway does.
	JWKSURL string
	Issuer  string
	// MigrateOnStart applies the migrations at start-up (dev and compose; production runs them
	// as a step of the deploy, M16).
	MigrateOnStart bool
}

// Load reads the environment. DATABASE_URL, RABBITMQ_URL and JWKS_URL are required.
func Load() (Config, error) {
	c := Config{
		ServiceName:    getenv("SERVICE_NAME", "puzzles"),
		Port:           getenv("PORT", "8086"),
		DatabaseURL:    os.Getenv("DATABASE_URL"),
		RabbitURL:      os.Getenv("RABBITMQ_URL"),
		JWKSURL:        os.Getenv("JWKS_URL"),
		Issuer:         getenv("JWT_ISSUER", "royale-gambit"),
		MigrateOnStart: getenv("MIGRATE_ON_START", "false") == "true",
	}
	var errs []error
	for _, v := range []struct{ key, val string }{{"DATABASE_URL", c.DatabaseURL}, {"RABBITMQ_URL", c.RabbitURL}, {"JWKS_URL", c.JWKSURL}} {
		if v.val == "" {
			errs = append(errs, fmt.Errorf("%s is required", v.key))
		}
	}
	return c, errors.Join(errs...)
}

func getenv(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}
