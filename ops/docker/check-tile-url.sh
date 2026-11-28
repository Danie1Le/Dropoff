#!/usr/bin/env bash
# Fails unless the web image build refuses a bad VITE_TILE_URL and accepts a good one (M9-6). The tile URL's origin goes
# into nginx's Content-Security-Policy, so web/Dockerfile validates it (web/scripts/tile-origin.sh). This builds only the
# Dockerfile's `nginx-config` stage, which does that check, so it takes seconds and needs no npm install.
# CI runs it after the images are built; locally: ops/docker/check-tile-url.sh
set -euo pipefail

cd "$(dirname "$0")/../.."
failed=0

build() {
    docker build --progress=plain --target nginx-config --build-arg "VITE_TILE_URL=$1" web 2>&1
}

for good in 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' 'https://{s}.tiles.example.com:8443/{z}/{x}/{y}.png'; do
    if build "$good" >/dev/null; then
        echo "accepted: $good"
    else
        echo "refused a good VITE_TILE_URL: $good" >&2
        failed=1
    fi
done

# Each of these would widen or break the policy: a second source, a new directive, a scheme-relative or upper-case
# scheme (the bundle would use the tiles and the policy refuse them), a character that breaks the build's own sed, and
# values of more than one line or with a control character, which must not be checked line by line (a build argument
# cannot hold a NUL byte, so there is no NUL case).
for bad in 'https://tiles.example.com *;/x' 'https://a#b/x' '//tiles.example.com/{z}/{x}/{y}.png' \
    'HTTPS://tiles.example.com/{z}/{x}/{y}.png' 'http://tiles.example.com/{z}/{x}/{y}.png' 'https://*.example.com/x' \
    'https://tiles.example.com:80a/x' $'https://a.com; script-src *\\\nhttps://b.com' $'https://a.com\nhttps://b.com' \
    $'https://a.com\n' $'https://a.com\r' $'https://a.com\t' $'https://a.com/\x01'; do
    if output=$(build "$bad"); then
        echo "built with a bad VITE_TILE_URL: $bad" >&2
        failed=1
    elif grep -q 'VITE_TILE_URL must be one line starting with https://host' <<<"$output"; then
        echo "refused: ${bad@Q}"
    else
        echo "failed without naming VITE_TILE_URL: $bad" >&2
        echo "$output" >&2
        failed=1
    fi
done

exit "$failed"
