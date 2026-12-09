#!/bin/sh
# Makes .env.prod from the example (infra/compose/test-server.env.example): each <generated> value becomes a fresh random secret
# (a 2048-bit RSA key for JWT_PRIVATE_KEY). Never overwrites an existing .env.prod, which holds
# the keys the server's data depends on. Needs only openssl. Usage: prod-env.sh <example> <out>
set -eu
example=$1
out=$2
if [ -e "$out" ]; then
  echo "$out exists already; it is left as it is." >&2
  exit 1
fi

# RabbitMQ's rabbit_password_hashing_sha256: base64(salt || sha256(salt || password)), 4-byte salt.
rabbit_hash() {
  tmp=$(mktemp -d)
  openssl rand 4 >"$tmp/salt"
  printf %s "$1" >"$tmp/password"
  cat "$tmp/salt" "$tmp/password" | openssl dgst -sha256 -binary >"$tmp/digest"
  cat "$tmp/salt" "$tmp/digest" | openssl base64 -A
  rm -r "$tmp"
}

umask 077
rabbit_password=$(openssl rand -hex 24)
while IFS= read -r line; do
  key=${line%%=*}
  case $line in
  *=\<generated\>)
    case $key in
    RABBITMQ_PASSWORD) value=$rabbit_password ;;
    RABBITMQ_PASSWORD_HASH) value=$(rabbit_hash "$rabbit_password") ;;
    JWT_PRIVATE_KEY) value=$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null | tr -d '\n') ;;
    INTERNAL_TOKEN) value=$(openssl rand -hex 32) ;;
    *) value=$(openssl rand -hex 24) ;;
    esac
    printf "%s='%s'\n" "$key" "$value"
    ;;
  *) printf '%s\n' "$line" ;;
  esac
done <"$example" >"$out"
echo "$out written (readable by you only). Next: put the Gmail app password in MAIL_PASSWORD."
