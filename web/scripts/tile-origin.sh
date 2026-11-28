#!/bin/sh
# Prints the origin the Content-Security-Policy must allow for the map tile URL $1 (the VITE_TILE_URL build argument,
# M9-6), and fails, naming VITE_TILE_URL, for anything but `https://host[:port]/...` with a host of letters, digits,
# dots and hyphens, optionally led by Leaflet's {s} subdomain (which becomes the CSP wildcard `*`). The origin goes
# straight into nginx's policy, so a value that could add a source or a directive (`*`, `;`, a space) is refused
# rather than escaped. Used by web/Dockerfile; ops/docker/check-tile-url.sh proves a bad value fails the build.
set -eu

tiles="${1:-https://tile.openstreetmap.org/}"
origin=$(printf '%s' "$tiles" | sed -nE 's#^(https://[^/]+).*#\1#p')
if ! printf '%s' "$origin" | grep -Eq '^https://(\{s\}\.)?[A-Za-z0-9.-]+(:[0-9]+)?$'; then
    echo "VITE_TILE_URL must start with https://host[:port] (host: letters, digits, dots, hyphens), got: $tiles" >&2
    exit 1
fi
printf '%s\n' "$origin" | sed 's#^https://{s}\.#https://*.#'
