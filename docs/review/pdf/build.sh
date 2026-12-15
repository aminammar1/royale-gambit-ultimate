#!/bin/sh
# Builds the game review method PDFs from their Markdown, with pandoc and Typst in Docker
# (docs/review/game-review-method.md, section 9.7). Run from anywhere; needs only Docker.
set -eu
cd "$(dirname "$0")/.."
image=pandoc/typst:3.14.0.0
for doc in game-review-method game-review-method.fr; do
  docker run --rm -u "$(id -u):$(id -g)" -v "$PWD:/data" "$image" \
    "$doc.md" --template=pdf/template.typ --pdf-engine=typst -o "$doc.pdf"
  echo "docs/review/$doc.pdf"
done
