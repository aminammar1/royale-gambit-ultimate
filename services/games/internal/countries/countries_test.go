package countries

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"
)

func TestCodesFromEachSource(t *testing.T) {
	for _, c := range []struct{ got, want string }{
		{FromLichess("NO"), "NO"},
		{FromLichess("GB-ENG"), "GB-ENG"},
		{FromLichess("GB-NIR"), "GB"},
		{FromLichess("ES-CT"), "ES"},
		{FromLichess("_earth"), ""},
		{FromLichess("EU"), ""},
		{FromLichess(""), ""},
		{FromChessCom("US"), "US"},
		{FromChessCom("XE"), "GB-ENG"},
		{FromChessCom("XC"), "ES"},
		{FromChessCom("XX"), ""},
		{FromFide("NOR"), "NO"},
		{FromFide("GER"), "DE"},
		{FromFide("NED"), "NL"},
		{FromFide("ENG"), "GB-ENG"},
		{FromFide("BRN"), "BH"}, // FIDE's Bahrain, ISO's Brunei
		{FromFide("BRU"), "BN"},
		{FromFide("IND"), "IN"},
		{FromFide("USA"), "US"},
		{FromFide("FID"), ""},
		{FromFide("???"), ""},
	} {
		if c.got != c.want {
			t.Errorf("got %q, want %q", c.got, c.want)
		}
	}
}

type fakeStore struct {
	missing map[string][]string
	saved   map[string]map[string]*string
	retry   map[string][]string
}

func (f *fakeStore) RetryCountries(_ context.Context, site string, keys []string, _ time.Time) error {
	if f.retry == nil {
		f.retry = map[string][]string{}
	}
	f.retry[site] = keys
	return nil
}

func (f *fakeStore) MissingCountries(_ context.Context, site string, _ int) ([]string, error) {
	return f.missing[site], nil
}

func (f *fakeStore) SetCountries(_ context.Context, site string, found map[string]*string) error {
	if f.saved == nil {
		f.saved = map[string]map[string]*string{}
	}
	f.saved[site] = found
	return nil
}

func TestAStepSavesEachSiteAndKeepsGoingPastAFailure(t *testing.T) {
	st := &fakeStore{missing: map[string][]string{
		"lichess": {"alice", "bob"}, "chesscom": {"down", "hikaru"}, "fide": {"1503014", "a", "b", "c", "d"},
	}}
	r := &Resolver{
		Store: st,
		Lichess: func(context.Context, []string) (map[string]string, error) {
			return map[string]string{"alice": "NO", "bob": ""}, nil
		},
		ChessCom: func(_ context.Context, u string) (string, error) {
			if u == "down" {
				return "", errors.New("site down")
			}
			return "US", nil
		},
		Fide: func(_ context.Context, id string) (string, error) {
			if id != "1503014" {
				return "", errors.New("site down")
			}
			return "NOR", nil
		},
	}
	n, err := r.Step(context.Background())
	if err == nil || n != 4 {
		t.Fatalf("settled %d, error %v", n, err)
	}
	s := st.saved
	if *s["lichess"]["alice"] != "NO" || s["lichess"]["bob"] != nil || *s["chesscom"]["hikaru"] != "US" ||
		*s["fide"]["1503014"] != "NO" {
		t.Fatalf("%v", s)
	}
	if _, tried := s["chesscom"]["down"]; tried {
		t.Fatal("a failed look-up was saved as none")
	}
	// The failing player waits; three failures in a row leave the last for the next step.
	if fmt.Sprint(st.retry) != "map[chesscom:[down] fide:[a b c]]" {
		t.Fatalf("retry %v", st.retry)
	}
}
