#!/usr/bin/env bash
# Smoke test for the running stack: health, a real round trip, and a contract check
# (Schemathesis) for every service. Used by `make smoke` and CI.
set -euo pipefail
cd "$(dirname "$0")/.."

SCHEMATHESIS_IMAGE=${SCHEMATHESIS_IMAGE:-schemathesis/schemathesis:stable}
MAILPIT=${MAILPIT:-http://localhost:8025}
fail=0

# contract_check <spec> <base url> [extra schemathesis args...]
contract_check() {
  local spec=$1 base=$2
  shift 2
  docker run --rm --network host -v "$PWD/contracts:/contracts:ro" "$SCHEMATHESIS_IMAGE" \
    run "/contracts/openapi/$spec" --url "$base" --checks all --max-examples 50 \
    --exclude-checks positive_data_acceptance "$@" || fail=1
}

# Read the whole body first: `curl | grep -q` fails under pipefail when grep exits early and
# curl gets SIGPIPE on a large body (Spring's Prometheus output).
check_metrics() {
  local metrics
  metrics=$(curl -fsS "$1/metrics")
  if grep -q '^http_' <<<"$metrics"; then echo "   metrics ok"; else echo "   no http metrics at $1"; fail=1; fi
}

json_field() { python3 -c "import json,sys; print(json.load(sys.stdin)[\"$1\"])"; }

base=http://localhost:8081
echo "== auth-profile $base"
curl -fsS "$base/health/ready" >/dev/null
curl -fsS "$base/.well-known/jwks.json" >/dev/null
curl -fsS -X POST "$base/v1/auth/guest" | json_field access_token >/dev/null
# A real email sign-in: the code comes back through Mailpit.
email="smoke-$(date +%s)-$RANDOM@example.com"
curl -fsS -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$email\"}" "$base/v1/auth/email/start"
# The mail can take a few seconds on a busy machine: wait for it, up to 15 s.
code=
for _ in $(seq 30); do
  sleep 0.5
  code=$(curl -fsS "$MAILPIT/api/v1/messages?limit=200" | python3 -c "
import json, re, sys
for m in json.load(sys.stdin)['messages']:
    if m['To'][0]['Address'] == '$email':
        print(re.search(r'\d{6}', m['Subject']).group()); break")
  [[ -n $code ]] && break
done
token=$(curl -fsS -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$email\",\"code\":\"$code\"}" \
  "$base/v1/auth/email/verify" | json_field access_token)
echo "   email sign-in ok"
# A profile to read back, so the contract check exercises GET /v1/profile beyond its 404.
curl -fsS -X PUT -H "Authorization: Bearer $token" -H 'Content-Type: application/json' \
  -d "{\"username\":\"smoke$(date +%s)\",\"country\":\"MA\",\"settings\":{},\"updated_at\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}" \
  "$base/v1/profile" >/dev/null
check_metrics "$base"
# Deleting the account is checked once, by hand below: fuzzed, it would delete the smoke account mid-run.
contract_check auth-profile.yaml "$base" --header "Authorization: Bearer $token" --exclude-operation-id deleteMyAccount
deleted=$(curl -sS -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $token" "$base/v1/account")
[[ $deleted == 204 ]] || { echo "   DELETE /v1/account answered $deleted"; fail=1; }
echo "   account delete ok"

start='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
base=http://localhost:8084
echo "== analysis $base"
curl -fsS "$base/health/ready" >/dev/null
best=$(curl -fsS -H 'Content-Type: application/json' -d "{\"fen\":\"$start\",\"depth\":8,\"multipv\":1}" \
  "$base/v1/analysis/positions" | json_field bestmove)
[[ $best =~ ^[a-h][1-8][a-h][1-8]$ ]] || { echo "   bestmove '$best' from the start position"; fail=1; }
check_metrics "$base"
# A JSON search may take up to SEARCH_LIMIT_MS (20 s): wait as long as the gateway would.
contract_check analysis.yaml "$base" --request-timeout 30

base=http://localhost:8085
echo "== games $base"
curl -fsS "$base/health/ready" >/dev/null
gtoken=$(curl -fsS -X POST http://localhost:8081/v1/auth/guest | json_field access_token)
# The Opera Game; the body built by json.dumps, since PGN tags are full of double quotes.
opera=$(python3 -c 'import json; print(json.dumps({"pgn": "[Event \"Paris Opera\"]\n[White \"Paul Morphy\"]\n[Black \"Duke Karl\"]\n[Result \"1-0\"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0"}))')
saved=$(curl -fsS -H "Authorization: Bearer $gtoken" -H 'Content-Type: application/json' -d "$opera" \
  "$base/v1/games" | json_field saved)
[[ $saved == 1 ]] || { echo "   saving the Opera Game: saved $saved, want 1"; fail=1; }
eco=$(curl -fsS -H "Authorization: Bearer $gtoken" "$base/v1/games?player=paul%20morphy&result=win" |
  python3 -c "import json, sys; print(json.load(sys.stdin)['items'][0]['eco'])")
[[ $eco == C41 ]] || { echo "   the Opera Game's opening: '$eco', want C41"; fail=1; }
check_metrics "$base"
contract_check games.yaml "$base" --header "Authorization: Bearer $gtoken" --exclude-path-regex '^/v1/(explorer|players)'
# The explorer's and the players' upstreams are a closed port under smoke, so their documented
# answer is 503 (explorer-unavailable, players-unavailable): every check but "no 5xx" there.
contract_check games.yaml "$base" --header "Authorization: Bearer $gtoken" --include-path-regex '^/v1/(explorer|players)' \
  --exclude-checks positive_data_acceptance,not_a_server_error

base=http://localhost:8086
echo "== puzzles $base"
curl -fsS "$base/health/ready" >/dev/null
ptoken=$(curl -fsS -X POST http://localhost:8081/v1/auth/guest | json_field access_token)
# Whichever set is built in: the next puzzle, solved along its own line (the player's moves are
# the odd ones); a first try is rated.
next=$(curl -fsS -H "Authorization: Bearer $ptoken" "$base/v1/puzzles/next")
pid=$(json_field id <<<"$next")
solution=$(python3 -c 'import json,sys; print(json.dumps({"moves": json.load(sys.stdin)["moves"][1::2]}))' <<<"$next")
correct=$(curl -fsS -H "Authorization: Bearer $ptoken" -H 'Content-Type: application/json' -d "$solution" \
  "$base/v1/puzzles/$pid/attempts" | json_field correct)
[[ $correct == True || $correct == true ]] || { echo "   solving $pid along its line: correct '$correct', want true"; fail=1; }
check_metrics "$base"
contract_check puzzles.yaml "$base" --header "Authorization: Bearer $ptoken"

base=http://localhost:8087
echo "== review $base"
curl -fsS "$base/health/ready" >/dev/null
rtoken=$(curl -fsS -X POST http://localhost:8081/v1/auth/guest | json_field access_token)
# The Opera Game again: queued, its first move graded live by the real engine, then cancelled.
rid=$(curl -fsS -H "Authorization: Bearer $rtoken" -H 'Content-Type: application/json' -d "$opera" \
  "$base/v1/reviews" | json_field id)
first=$(curl -sSN --max-time 120 -H "Authorization: Bearer $rtoken" -H 'Accept: text/event-stream' \
  "$base/v1/reviews/$rid" | grep -m1 '^event: ply' || true)
[[ -n $first ]] || { echo "   no move of the Opera Game graded within 120 s"; fail=1; }
status=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $rtoken" "$base/v1/reviews/$rid/job")
[[ $status == 204 ]] || { echo "   cancelling the review: $status, want 204"; fail=1; }
check_metrics "$base"
contract_check review.yaml "$base" --header "Authorization: Bearer $rtoken"

# The real path from the desktop app: everything through the gateway.
gw=http://localhost:8080
echo "== gateway $gw"
curl -fsS "$gw/health/ready" >/dev/null
email="via-gateway-$(date +%s)-$RANDOM@example.com"
curl -fsS -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$email\"}" "$gw/v1/auth/email/start"
# The mail can take a few seconds on a busy machine: wait for it, up to 15 s.
code=
for _ in $(seq 30); do
  sleep 0.5
  code=$(curl -fsS "$MAILPIT/api/v1/messages?limit=200" | python3 -c "
import json, re, sys
for m in json.load(sys.stdin)['messages']:
    if m['To'][0]['Address'] == '$email':
        print(re.search(r'\d{6}', m['Subject']).group()); break")
  [[ -n $code ]] && break
done
token=$(curl -fsS -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$email\",\"code\":\"$code\"}" \
  "$gw/v1/auth/email/verify" | json_field access_token)
status=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" "$gw/v1/profile")
[[ $status == 404 ]] || { echo "   GET /v1/profile through the gateway: $status, want 404 (no profile yet)"; fail=1; }
# What the Settings credential cards read.
label=$(curl -fsS -H "Authorization: Bearer $token" "$gw/v1/auth/identities" |
  python3 -c "import json, sys; print(json.load(sys.stdin)[0]['label'])")
[[ $label == "$email" ]] || { echo "   identities through the gateway: got '$label', want $email"; fail=1; }
status=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer not.a.token" "$gw/v1/profile")
[[ $status == 401 ]] || { echo "   a bad token got $status at the gateway, want 401"; fail=1; }
status=$(curl -s -o /dev/null -w '%{http_code}' "$gw/.well-known/jwks.json")
[[ $status == 404 ]] || { echo "   the JWKS is public through the gateway ($status)"; fail=1; }
# Analysis through the gateway: a guest token is enough; none is not.
guest=$(curl -fsS -X POST "$gw/v1/auth/guest" | json_field access_token)
body="{\"fen\":\"$start\",\"moves\":[\"e2e4\"],\"depth\":6,\"multipv\":2}"
side=$(curl -fsS -H "Authorization: Bearer $guest" -H 'Content-Type: application/json' -d "$body" \
  "$gw/v1/analysis/positions" | json_field side_to_move)
[[ $side == b ]] || { echo "   analysis through the gateway: side_to_move '$side', want b"; fail=1; }
events=$(curl -fsSN -H "Authorization: Bearer $guest" -H 'Accept: text/event-stream' -H 'Content-Type: application/json' \
  -d "{\"fen\":\"$start\",\"depth\":7,\"multipv\":1}" "$gw/v1/analysis/positions" | grep -c '^event: result' || true)
[[ $events == 1 ]] || { echo "   analysis stream through the gateway: $events result events, want 1"; fail=1; }
status=$(curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d "$body" "$gw/v1/analysis/positions")
[[ $status == 401 ]] || { echo "   analysis without a token got $status at the gateway, want 401"; fail=1; }
# Games through the gateway: a guest's own library; no token, no library.
count=$(curl -fsS -H "Authorization: Bearer $guest" "$gw/v1/games" | python3 -c "import json, sys; print(len(json.load(sys.stdin)['items']))")
[[ $count == 0 ]] || { echo "   a new guest's library through the gateway has $count games, want 0"; fail=1; }
status=$(curl -s -o /dev/null -w '%{http_code}' "$gw/v1/games")
[[ $status == 401 ]] || { echo "   games without a token got $status at the gateway, want 401"; fail=1; }
# Puzzles through the gateway: a guest's token is enough; none is not.
id=$(curl -fsS -H "Authorization: Bearer $guest" "$gw/v1/puzzles/daily?date=2026-12-04" |
  python3 -c "import json, sys; print(json.load(sys.stdin)['puzzle']['id'])")
[[ -n $id ]] || { echo "   the daily puzzle through the gateway: no id"; fail=1; }
status=$(curl -s -o /dev/null -w '%{http_code}' "$gw/v1/puzzles/next")
[[ $status == 401 ]] || { echo "   puzzles without a token got $status at the gateway, want 401"; fail=1; }
check_metrics "$gw"
echo "   email sign-in, identities, profile, analysis, games, puzzles and token checks through the gateway ok"

exit $fail
