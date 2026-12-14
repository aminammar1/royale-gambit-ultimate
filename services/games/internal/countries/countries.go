// Package countries reads a player's country from each place it comes from (a Lichess flag, a
// Chess.com country, a FIDE federation) as one code: ISO 3166-1 alpha-2, or GB-ENG, GB-SCT and
// GB-WLS for the nations that play as federations of their own. "" is no country.
package countries

import "strings"

// nations are the British nations that are federations of their own in chess.
var nations = map[string]bool{"GB-ENG": true, "GB-SCT": true, "GB-WLS": true}

// known holds every ISO 3166-1 alpha-2 code.
var known = func() map[string]bool {
	m := make(map[string]bool, len(iso3))
	for _, a2 := range iso3 {
		m[a2] = true
	}
	return m
}()

func checked(code string) string {
	if known[code] || nations[code] {
		return code
	}
	return ""
}

// FromLichess reads a Lichess profile flag: "NO", "GB-ENG"; a region of a country ("ES-CT",
// "GB-NIR") counts as its country; the flags of no country ("_earth", "_rainbow", "EU") are "".
func FromLichess(flag string) string {
	flag = strings.ToUpper(strings.TrimSpace(flag))
	if nations[flag] {
		return flag
	}
	if i := strings.IndexByte(flag, '-'); i > 0 {
		flag = flag[:i]
	}
	return checked(flag)
}

// chessComRegions are Chess.com's own codes, in place of ISO codes, for regions and nations.
var chessComRegions = map[string]string{
	"XE": "GB-ENG", "XS": "GB-SCT", "XW": "GB-WLS",
	"XA": "ES", "XB": "ES", "XC": "ES", "XG": "ES", // Canary Islands, Basque Country, Catalonia, Galicia
	"XK": "XK", // Kosovo
	"XP": "PS",
}

// FromChessCom reads the last part of a Chess.com country URL: "US", or "XE" for England.
func FromChessCom(code string) string {
	code = strings.ToUpper(strings.TrimSpace(code))
	if c, ok := chessComRegions[code]; ok {
		return c
	}
	return checked(code)
}

// fideCodes are the FIDE federation codes that are not the country's ISO alpha-3 code (FIDE
// mostly follows the Olympic committee's), or that ISO gives to another country.
var fideCodes = map[string]string{
	"ENG": "GB-ENG", "SCO": "GB-SCT", "WLS": "GB-WLS", "KOS": "XK",
	"AHO": "CW", "ALG": "DZ", "ANG": "AO", "ANT": "AG", "ARU": "AW", "BAH": "BS", "BAN": "BD", "BAR": "BB",
	"BER": "BM", "BHU": "BT", "BIZ": "BZ", "BOT": "BW", "BRN": "BH", "BRU": "BN", "BUL": "BG", "BUR": "BF",
	"CAM": "KH", "CAY": "KY", "CGO": "CG", "CHA": "TD", "CHI": "CL", "CRC": "CR", "CRO": "HR", "DEN": "DK",
	"ESA": "SV", "FAI": "FO", "FIJ": "FJ", "GAM": "GM", "GCI": "GG", "GEQ": "GQ", "GER": "DE", "GRE": "GR",
	"GRN": "GD", "GUA": "GT", "GUI": "GN", "HAI": "HT", "HON": "HN", "INA": "ID", "IOM": "IM", "IRI": "IR",
	"ISV": "VI", "IVB": "VG", "JCI": "JE", "KSA": "SA", "KUW": "KW", "LAT": "LV", "LBA": "LY", "LES": "LS",
	"LIB": "LB", "MAD": "MG", "MAS": "MY", "MAW": "MW", "MGL": "MN", "MNC": "MC", "MRI": "MU", "MTN": "MR",
	"MYA": "MM", "NCA": "NI", "NED": "NL", "NEP": "NP", "NGR": "NG", "NIG": "NE", "OMA": "OM", "PAR": "PY",
	"PHI": "PH", "PLE": "PS", "POR": "PT", "PUR": "PR", "RSA": "ZA", "SAM": "WS", "SEY": "SC", "SIN": "SG",
	"SKN": "KN", "SLO": "SI", "SOL": "SB", "SRI": "LK", "SUD": "SD", "SUI": "CH", "TAN": "TZ", "TGA": "TO",
	"TOG": "TG", "TPE": "TW", "TRI": "TT", "UAE": "AE", "URU": "UY", "VAN": "VU", "VIE": "VN", "VIN": "VC",
	"ZAM": "ZM", "ZIM": "ZW",
	"FID": "", // FIDE's own flag
}

// FromFide reads a FIDE federation: "NOR", "GER", "ENG".
func FromFide(federation string) string {
	federation = strings.ToUpper(strings.TrimSpace(federation))
	if c, ok := fideCodes[federation]; ok {
		return c
	}
	return iso3[federation]
}
