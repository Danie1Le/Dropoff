# Sourced by the measurement scripts, from the repo root with PROJECT set. Each measurement runs in a Compose project of
# its own, so it never reads, stops or deletes anything of another stack.

BUILD=true

die() {
    echo "$*" >&2
    exit 1
}

# Prints the comment at the top of the script as its help. The scripts are in this folder and run from the repo root.
usage() {
    sed -n '2,/^set /{/^#/s/^# \{0,1\}//p;}' "ops/perf/$(basename "$0")"
}

usage_error() {
    { echo "$*"; echo; usage; } >&2
    exit 2
}

# 90, 90s or 10m, in seconds.
seconds() {
    [ -n "$1" ] || usage_error "--duration needs a value"
    [[ "$1" =~ ^([1-9][0-9]{0,5})(s|m)?$ ]] || die "Not a duration: '$1' (use 90s or 10m)"
    if [ "${BASH_REMATCH[2]}" = m ]; then echo $((BASH_REMATCH[1] * 60)); else echo "${BASH_REMATCH[1]}"; fi
}

# MSYS_NO_PATHCONV stops Git Bash rewriting paths meant for the container, such as /opt/kafka/bin.
compose() {
    MSYS_NO_PATHCONV=1 docker compose -p "$PROJECT" -f compose.yaml -f ops/perf/compose.measure.yaml \
        --profile demo --profile load "$@"
}

# Builds the images (unless --no-build), then starts the given services, and what they depend on, on empty volumes.
# From here on the stack is removed however the script ends.
start_stack() {
    docker info > /dev/null 2>&1 || die "Docker is not running."
    if [ -n "$(compose ps -aq)$(docker volume ls -q --filter "label=com.docker.compose.project=$PROJECT")" ]; then
        die "The Compose project $PROJECT already exists: another run, or one that was cut off. If nothing is using it," \
            "remove it with: docker compose -p $PROJECT down -v --remove-orphans"
    fi
    trap stop_stack EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    if $BUILD; then
        ./gradlew :services:merchant:bootJar :services:order:bootJar :services:dispatch:bootJar :tools:simulator:installDist
        compose build "$@"
    fi
    compose up -d --wait --wait-timeout 300 "$@"
}

stop_stack() {
    local status=$?
    trap - EXIT INT TERM
    # shellcheck disable=SC2046
    kill $(jobs -p) 2> /dev/null || true
    compose down -v --remove-orphans || echo "Could not remove the Compose project $PROJECT" >&2
    exit "$status"
}
