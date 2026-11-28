#!/bin/sh
# Prints the origin the Content-Security-Policy must allow for the map tile URL $1 (the VITE_TILE_URL build argument,
# M9-6), and fails, naming VITE_TILE_URL, for anything but one line of `https://host[:port]/...` with a host of letters,
# digits, dots and hyphens, optionally led by Leaflet's {s} subdomain (which becomes the CSP wildcard `*`). The origin
# goes straight into nginx's policy, so a value that could add a source or a directive (`*`, `;`, a space, a line break)
# is refused rather than escaped. The value is checked whole, never line by line. Used by web/Dockerfile;
# ops/docker/check-tile-url.sh proves a bad value fails the build.
set -eu
export LC_ALL=C

tiles="${1:-https://tile.openstreetmap.org/}"
refuse() {
    echo "VITE_TILE_URL must be one line starting with https://host[:port] (host: letters, digits, dots, hyphens)" >&2
    exit 1
}

# Anything but printable ASCII (a line break, a tab, a control character) is refused before any other check.
[ "$(printf '%s' "$tiles" | tr -d '\040-\176' | wc -c)" -eq 0 ] || refuse
printf '%s' "$tiles" | grep -Eq '^https://(\{s\}\.)?[A-Za-z0-9.-]+(:[0-9]+)?(/[^ ]*)?$' || refuse
printf '%s\n' "$tiles" | sed -E 's#^(https://[^/]+).*#\1#; s#^https://\{s\}\.#https://*.#'
