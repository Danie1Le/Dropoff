#!/usr/bin/env bash
# Crash test (docs/perf/crash-test.md): places orders while killing the services and the Kafka broker in turn, lets the
# events drain, then counts the ones lost, sent twice or applied twice. Exits non-zero if any check fails, or if too
# little happened for the checks to mean anything. Run by hand, never in CI.
#
# Usage: ops/perf/crash-test.sh [--duration 10m] [--rate 10] [--no-build] [--dry-run]
#   --duration  how long to place orders and kill services (90s, 10m). Use 5m for a trial: a shorter run can
#               end before enough orders are delivered. The build, the start and the drain come on top.
#   --rate      orders a second.
#   --no-build  use the images tagged local as they are, instead of building the jars and those images first.
#   --dry-run   print what would run and the least that must happen, and stop. Needs no Docker.
#
# Every 25 s it kills one of the services (docker kill -s KILL) and starts it again 3 s later. A round is order,
# dispatch, merchant, three times over, then Kafka. Only whole rounds run, so 10 minutes make 20 kills: 6 of each
# service and 2 of Kafka. A run too short for one round (250 s) kills what it has time for, and never Kafka.
#
# Docker must be running. The stack runs in its own Compose project, dropoff-crash-test, with empty volumes and no
# published ports, and is removed at the end or on Ctrl+C. The k6 and service logs stay in a temporary folder, named at
# the end.
set -euo pipefail

cd "$(dirname "$0")/../.."
PROJECT=dropoff-crash-test
. ops/perf/measure-lib.sh

DURATION=600
RATE=10
DRY_RUN=false
KILL_EVERY=25
DOWN_FOR=3
SERVICES=(order dispatch merchant kafka)
ROUND=(order dispatch merchant order dispatch merchant order dispatch merchant kafka)
# The drain is done once nothing has changed for this long, and given up on after DRAIN_LIMIT.
QUIET_FOR=30
DRAIN_LIMIT=900

while [ $# -gt 0 ]; do
    case "$1" in
        --duration) DURATION=$(seconds "${2:-}"); shift 2 ;;
        --rate) RATE="${2:-}"; [ -n "$RATE" ] || usage_error "--rate needs a value"; shift 2 ;;
        --no-build) BUILD=false; shift ;;
        --dry-run) DRY_RUN=true; shift ;;
        -h | --help) usage; exit 0 ;;
        *) die "Unknown option $1 (see --help)" ;;
    esac
done
[[ "$RATE" =~ ^[1-9][0-9]{0,2}$ ]] || die "--rate must be a whole number from 1 to 999"
[ "$DURATION" -gt "$KILL_EVERY" ] || die "--duration must be over ${KILL_EVERY}s, or nothing is killed"

# One line per kill: the second it happens and the service. Whole rounds only, unless there is no time for one.
kill_plan() {
    local i kills=$(((DURATION - 1) / KILL_EVERY)) round=${#ROUND[@]}
    [ "$kills" -lt "$round" ] || kills=$((kills / round * round))
    for ((i = 0; i < kills; i++)); do
        echo "$(((i + 1) * KILL_EVERY)) ${ROUND[i % round]}"
    done
}

KAFKA_NOTE=
[[ "$(kill_plan)" == *kafka* ]] || KAFKA_NOTE=" Kafka was not killed: the run was too short for a whole round."

# What the run must reach, or its checks had too little to look at: "<what> <at least> <actual>" lines, separated by
# tabs. The counts of answers and events (\N here) come from the database. Merchants need up to a minute to get an order
# ready, so events count from the second minute. READY is half of the orders asked for since then. The courier events
# are a quarter of the published run's (165 assigned, 152 picked up and 136 delivered in 10 minutes, with as many
# kills), since how many orders 30 couriers finish varies with the places drawn and with what each kill interrupts.
KILLS=0
RESTARTS=0
SIMULATOR_UP=0
floors() {
    local planned later=$((DURATION > 60 ? DURATION - 60 : 0))
    planned=$(kill_plan | wc -l)
    # A quarter of a count from the published run, scaled to this one.
    quarter() { echo $(($1 * later / 540 / 4 + 1)); }
    printf '%s\t%d\t%s\n' \
        '201 answers' $((RATE * DURATION / 2)) '\N' \
        'OrderReady' $((RATE * later / 2 + 1)) '\N' \
        'CourierAssigned' "$(quarter 165)" '\N' \
        'OrderPickedUp' "$(quarter 152)" '\N' \
        'OrderDelivered' "$(quarter 136)" '\N' \
        'kills' "$planned" "$KILLS" \
        'restarts after a kill' "$planned" "$RESTARTS" \
        'simulator running until the drain' 1 "$SIMULATOR_UP"
}

if $DRY_RUN; then
    echo "Compose project $PROJECT, build: $BUILD"
    echo "Load: $RATE orders a second for $DURATION s, about $((RATE * DURATION)) orders"
    echo "Kills, each down for $DOWN_FOR s:"
    kill_plan | sed 's/^\([0-9]*\) \(.*\)$/  at \1 s: \2/'
    [ -z "$KAFKA_NOTE" ] || echo "  Kafka is not killed: a whole round takes $((${#ROUND[@]} * KILL_EVERY)) s"
    echo "At least:"
    floors | awk -F '\t' '{ print "  " $1 ": " $2 }'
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

inspect() {
    docker inspect -f "{{$2}}" "$(container "$1")"
}

wait_until_healthy() {
    local service end=$((SECONDS + 180))
    for service in "${SERVICES[@]}"; do
        until [ "$(inspect "$service" .State.Health.Status)" = healthy ]; do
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

# The sum of the earliest or latest offsets of the topics matching a pattern: offsets <pattern> <earliest|latest>
offsets() {
    compose exec -T kafka /opt/kafka/bin/kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic "$1" \
        --time "$2" 2>> "$WORK/kafka-errors.log" \
        | awk -F: 'NF == 3 { n += $3; rows++ } END { if (!rows) exit 1; print n }' \
        || die "FAILED: could not read the $2 offsets of $1, see $WORK/kafka-errors.log"
}

# Writes every record of a topic to $WORK/<topic>.tsv, one "<headers> <value>" line each. The consumer can stop early
# and still exit 0, so the lines must add up to the records the topic holds. None has been compacted away: Kafka never
# compacts a partition's newest segment, and a run fills no more than that one.
dump() {
    local topic=$1 first last dumped
    compose exec -T kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic "$topic" \
        --from-beginning --timeout-ms 20000 --formatter-property print.headers=true \
        > "$WORK/$topic.tsv" 2>> "$WORK/kafka-errors.log" \
        || die "FAILED: could not dump $topic, see $WORK/kafka-errors.log"
    first=$(offsets "$topic" earliest)
    last=$(offsets "$topic" latest)
    dumped=$(wc -l < "$WORK/$topic.tsv")
    [ "$dumped" -eq $((last - first)) ] \
        || die "FAILED: dumped $dumped of the $((last - first)) records on $topic, see $WORK/kafka-errors.log"
}

count_events() {
    local database topic dead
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
            CREATE TABLE dead_letters (records bigint);
            CREATE TABLE floors (what text, at_least bigint, actual bigint);'
    } | sql dropoff
    sed -n 's/.*order-created \([0-9][0-9]*\).*/\1/p' "$WORK/k6.log" | sql dropoff -c 'COPY answered FROM STDIN'
    for topic in order-events courier-events courier-locations merchants menu-items; do
        dump "$topic"
        # The quote is a character JSON never holds, so nothing in a value is taken for one.
        awk -v topic="$topic" '{ print topic "\t" $0 }' "$WORK/$topic.tsv" \
            | sql dropoff -c "COPY records FROM STDIN (FORMAT csv, DELIMITER E'\\t', QUOTE E'\\x01')"
    done
    dead=$(offsets '.*\.DLT' latest)
    echo "$dead" | sql dropoff -c 'COPY dead_letters FROM STDIN'
    floors | sql dropoff -c 'COPY floors FROM STDIN'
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
while read -r at service; do
    while [ $((SECONDS - start)) -lt "$at" ]; do sleep 1; done
    # Killing a service that is still down would prove nothing.
    [ "$(inspect "$service" .State.Health.Status)" = healthy ] || die "FAILED: $service was not healthy at $at s"
    started=$(inspect "$service" .State.StartedAt)
    echo "  $at s: killing $service"
    docker kill -s KILL "$(container "$service")" > /dev/null
    KILLS=$((KILLS + 1))
    sleep "$DOWN_FOR"
    docker start "$(container "$service")" > /dev/null
    [ "$(inspect "$service" .State.StartedAt)" = "$started" ] || RESTARTS=$((RESTARTS + 1))
done < <(kill_plan)
wait "$load" || die "The load failed: $(tail -n 5 "$WORK/k6.log")"
wait_until_healthy

[ "$(inspect simulator .State.Running)" != true ] || SIMULATOR_UP=1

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
sql dropoff -P footer=off -c 'SELECT what AS "must reach", at_least, actual FROM floors'
echo "Redeliveries a consumer skipped: $(grep -c 'Skipped event' "$WORK/services.log" || true)."
echo "Logs: $WORK"
failed=$(sql dropoff -At -c "SELECT count(*) FROM checks WHERE kind <> 'info' AND count > 0")
short=$(sql dropoff -At -c 'SELECT count(*) FROM floors WHERE actual < at_least')
$drained || die "FAILED: events were still moving $DRAIN_LIMIT s after the load ended"
[ "$failed" = 0 ] || die "FAILED: $failed checks found events lost, sent twice or applied twice"
[ "$short" = 0 ] || die "FAILED: too little happened to prove anything: $short of the counts above are too low"
echo "PASSED: nothing lost, sent twice or applied twice.$KAFKA_NOTE"
