#!/usr/bin/env bash
# Time from a status change to the screen (README, "Web app speed and size"): follows 50 orders in a real browser through
# Accept, Start preparing and Ready, 150 changes in all, and prints the median, p95 and maximum. The measuring itself is
# in web/scripts/measure-latency.mjs. Run by hand, never in CI.
#
# Usage: ops/perf/status-latency.sh [--duration 60s] [--no-build] [--dry-run]
#   --duration  open no new order after this long (90s, 10m), for a trial. Without it, all 50 orders are measured.
#   --no-build  use the images tagged local as they are, instead of building the jars and those images first.
#   --dry-run   print what would run, and stop. Needs no Docker.
#
# It needs the web dependencies and a browser: `npm ci` and `npx playwright install chromium` in web/, or
# BROWSER_CHANNEL=msedge (or chrome) to use an installed one. Docker must be running. The stack, without the simulator,
# runs in its own Compose project, dropoff-status-latency, with empty volumes and only the web app published, on
# 127.0.0.1:18080 (MEASURE_PORT changes it). It is removed at the end or on Ctrl+C.
set -euo pipefail

cd "$(dirname "$0")/../.."
PROJECT=dropoff-status-latency
. ops/perf/measure-lib.sh

DURATION=
DRY_RUN=false
export MEASURE_PORT="${MEASURE_PORT:-18080}"

while [ $# -gt 0 ]; do
    case "$1" in
        --duration) DURATION=$(seconds "${2:-}"); shift 2 ;;
        --no-build) BUILD=false; shift ;;
        --dry-run) DRY_RUN=true; shift ;;
        -h | --help) usage; exit 0 ;;
        *) die "Unknown option $1 (see --help)" ;;
    esac
done

if $DRY_RUN; then
    echo "Compose project $PROJECT, build: $BUILD, web app on http://localhost:$MEASURE_PORT"
    echo "Then: 50 orders, 3 status changes each, ${DURATION:+no new order after $DURATION s, }print, remove the project"
    exit 0
fi
[ -d web/node_modules/@playwright/test ] || die "Run npm ci in web/ first (and npx playwright install chromium)"

start_stack merchant order dispatch web
BASE_URL="http://localhost:$MEASURE_PORT" MEASURE_SECONDS="$DURATION" node web/scripts/measure-latency.mjs
