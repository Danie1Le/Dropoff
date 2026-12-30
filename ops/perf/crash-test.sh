#!/usr/bin/env bash
# Crash test (docs/perf/crash-test.md): places orders while killing the services and the Kafka broker in turn, lets the
# events drain, then counts the ones lost, sent twice or applied twice. Exits non-zero if any check fails. Run by hand,
# never in CI.
#
# Usage: ops/perf/crash-test.sh [--duration 10m] [--rate 10] [--no-build] [--dry-run]
#   --duration  how long to place orders and kill services (90s, 10m); 2m is enough for a trial. The build, the start
#               and the drain come on top.
#   --rate      orders a second.
#   --no-build  use the images tagged local as they are, instead of building the jars and those images first.
#   --dry-run   print what would run, and stop. Needs no Docker.
#
# Every 25 s it kills the next of order, dispatch, merchant and Kafka (docker kill -s KILL) and starts it again 3 s
# later. Docker must be running. The stack runs in its own Compose project, dropoff-crash-test, with
# empty volumes and no published ports, and is removed at the end or on Ctrl+C. The k6 and service logs stay in a
# temporary folder, named at the end.
set -euo pipefail

cd "$(dirname "$0")/../.."
PROJECT=dropoff-crash-test
. ops/perf/measure-lib.sh

DURATION=600
RATE=10
DRY_RUN=false
KILL_EVERY=25
DOWN_FOR=3
ROTATION=(order dispatch merchant kafka)
# The drain is done once nothing has changed for this long, and given up on after DRAIN_LIMIT.
QUIET_FOR=30
DRAIN_LIMIT=900

while [ $# -gt 0 ]; do
    case "$1" in
        --duration) DURATION=$(seconds "${2:-}"); shift 2 ;;
        --rate) RATE="${2:-}"; shift 2 ;;
        --no-build) BUILD=false; shift ;;
        --dry-run) DRY_RUN=true; shift ;;
        -h | --help) usage; exit 0 ;;
        *) die "Unknown option $1 (see --help)" ;;
    esac
done
[[ "$RATE" =~ ^[1-9][0-9]{0,2}$ ]] || die "--rate must be a whole number from 1 to 999"
[ "$DURATION" -gt "$KILL_EVERY" ] || die "--duration must be over ${KILL_EVERY}s, or nothing is killed"

# One line per kill: the second it happens and the service.
kill_plan() {
    local at i=0
    for ((at = KILL_EVERY; at < DURATION; at += KILL_EVERY)); do
        echo "$at ${ROTATION[i++ % ${#ROTATION[@]}]}"
    done
}

if $DRY_RUN; then
    echo "Compose project $PROJECT, build: $BUILD"
    echo "Load: $RATE orders a second for $DURATION s, about $((RATE * DURATION)) orders"
    echo "Kills, each down for $DOWN_FOR s:"
    kill_plan | sed 's/^\([0-9]*\) \(.*\)$/  at \1 s: \2/'
    echo "Then: stop the simulator, wait up to $DRAIN_LIMIT s for the events to drain, count, remove the project"
    exit 0
fi

container() {
    echo "$PROJECT-$1-1"
}

# psql as the superuser on one database: sql <database> [psql options]
sql() {
    local database=$1
    shift
    compose exec -T postgres psql -U dropoff -d "$database" -v ON_ERROR_STOP=1 -q "$@"
}

wait_until_healthy() {
    local service end=$((SECONDS + 180))
    for service in "${ROTATION[@]}"; do
        until [ "$(docker inspect -f '{{.State.Health.Status}}' "$(container "$service")")" = healthy ]; do
            [ "$SECONDS" -lt "$end" ] || die "$service did not become healthy again after its last kill"
            sleep 2
        done
    done
}

# "<rows in the outboxes> <consumer lag> <orders per status>": "0 0 ..." and unchanging once everything has drained.
progress() {
    local database rows=0 lag
    for database in order_db dispatch_db merchant_db; do
        rows=$((rows + $(sql "$database" -At -c 'SELECT count(*) FROM event_publication')))
    done
    # A partition with no committed offset shows "-" for its lag: all of its records are still to be read.
    lag=$(compose exec -T kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 \
        --describe --all-groups 2> /dev/null \
        | awk '$3 ~ /^[0-9]+$/ { rows++; lag += ($6 == "-" ? $5 : $6) } END { print rows ? lag : "unknown" }')
    echo "$rows $lag $(sql order_db -At -c "SELECT string_agg(status || '=' || n, ' ' ORDER BY status)
        FROM (SELECT status, count(*) AS n FROM orders GROUP BY status) s")"
}

drain() {
    local now last= since=$SECONDS end=$((SECONDS + DRAIN_LIMIT))
    while [ "$SECONDS" -lt "$end" ]; do
        now=$(progress) || now=unknown
        if [ "$now" != "$last" ]; then
            echo "  outbox rows, consumer lag, orders: $now"
            last=$now
            since=$SECONDS
        elif [[ "$now" == "0 0 "* ]] && [ $((SECONDS - since)) -ge "$QUIET_FOR" ]; then
            return 0
        fi
        sleep 5
    done
    return 1
}

# Every record of the two event topics, one "<topic> <headers> <value>" line each, separated by tabs.
dump_events() {
    compose exec -T kafka bash -s << 'DUMP'
set -euo pipefail
for topic in order-events courier-events; do
    /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic "$topic" --from-beginning \
        --timeout-ms 20000 --formatter-property print.headers=true < /dev/null 2> /dev/null \
        | awk -v topic="$topic" '{ print topic "\t" $0 }'
done
DUMP
}

count_events() {
    # The three service databases, readable side by side in the admin database.
    {
        echo 'CREATE EXTENSION postgres_fdw;'
        for database in order_db dispatch_db merchant_db; do
            echo "CREATE SERVER $database FOREIGN DATA WRAPPER postgres_fdw OPTIONS (dbname '$database');
                CREATE USER MAPPING FOR dropoff SERVER $database OPTIONS (user 'dropoff');
                CREATE SCHEMA $database;
                IMPORT FOREIGN SCHEMA public FROM SERVER $database INTO $database;"
        done
        echo 'CREATE TABLE answered (order_id bigint);
            CREATE TABLE records (topic text, headers text, value jsonb);
            CREATE TABLE dead_letters (records bigint);'
    } | sql dropoff
    sed -n 's/.*order-created \([0-9][0-9]*\).*/\1/p' "$WORK/k6.log" | sql dropoff -c 'COPY answered FROM STDIN'
    # The quote is a character JSON never holds, so nothing in a value is taken for one.
    dump_events | sql dropoff -c "COPY records FROM STDIN (FORMAT csv, DELIMITER E'\\t', QUOTE E'\\x01')"
    compose exec -T kafka /opt/kafka/bin/kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic '.*\.DLT' \
        | awk -F: '{ n += $3 } END { print n + 0 }' | sql dropoff -c 'COPY dead_letters FROM STDIN'
    sql dropoff < ops/perf/crash-test-checks.sql
}

WORK=$(mktemp -d "${TMPDIR:-/tmp}/dropoff-crash-test-XXXXXX")
start_stack order dispatch merchant simulator
compose pull -q k6

echo "Waiting for the simulator to seed and start its bots"
end=$((SECONDS + 180))
until [[ "$(compose logs --no-color simulator)" == *"Running "*" bots"* ]]; do
    [ "$SECONDS" -lt "$end" ] || die "The simulator did not start its bots"
    sleep 2
done

echo "Placing $RATE orders a second for $DURATION s"
compose run --rm -T --no-deps -e "RATE=$RATE" -e "DURATION=${DURATION}s" k6 run --quiet crash-load.js \
    > "$WORK/k6.log" 2>&1 &
load=$!
until grep -q order-created "$WORK/k6.log"; do
    kill -0 "$load" 2> /dev/null || die "The load did not start: $(tail -n 5 "$WORK/k6.log")"
    sleep 1
done
start=$SECONDS
kills=0
while read -r at service; do
    while [ $((SECONDS - start)) -lt "$at" ]; do sleep 1; done
    echo "  $at s: killing $service"
    docker kill -s KILL "$(container "$service")" > /dev/null
    sleep "$DOWN_FOR"
    docker start "$(container "$service")" > /dev/null
    kills=$((kills + 1))
done < <(kill_plan)
wait "$load" || die "The load failed: $(tail -n 5 "$WORK/k6.log")"
wait_until_healthy

echo "Draining"
compose stop simulator
drained=true
drain || drained=false
# Stopped, so that no job changes a row between one count and the next.
compose stop order dispatch merchant
compose logs --no-color order dispatch merchant > "$WORK/services.log"

echo "Counting"
count_events
sql dropoff -P footer=off -c 'SELECT kind, what, count FROM checks ORDER BY n'
echo "Forced crashes: $kills. Redeliveries a consumer skipped: $(grep -c 'Skipped event' "$WORK/services.log" || true)."
echo "Logs: $WORK"
failed=$(sql dropoff -At -c "SELECT count(*) FROM checks WHERE kind <> 'info' AND count > 0")
$drained || die "FAILED: events were still moving $DRAIN_LIMIT s after the load ended"
[ "$failed" = 0 ] || die "FAILED: $failed checks found events lost, sent twice or applied twice"
echo "PASSED: nothing lost, sent twice or applied twice"
