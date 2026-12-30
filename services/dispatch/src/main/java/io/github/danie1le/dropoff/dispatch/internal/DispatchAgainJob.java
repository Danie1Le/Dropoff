package io.github.danie1le.dropoff.dispatch.internal;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.SequencedSet;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Dispatches WAITING orders that have no open offer (M3-2, decisions #13, #14): ones no courier was in range for, or
 * whose dispatch failed. Every 10 s it takes the ones a free courier can serve, oldest first, until none is left (ticket
 * #235): one order per transaction, safe on several instances because each row is taken with {@code SKIP LOCKED}. An
 * order that gets no offer is skipped for the rest of the run, which ends after {@value #MAX_FAILED_PER_RUN} of those
 * or after {@link #MAX_RUN_TIME}; the next run goes on.
 */
@Component
class DispatchAgainJob {

    /** The most attempts in one run that send no offer. */
    static final int MAX_FAILED_PER_RUN = 50;

    /** No order is picked after this long: the offer-timeout job waits for this one's thread. */
    static final Duration MAX_RUN_TIME = Duration.ofSeconds(5);

    private static final Logger log = LoggerFactory.getLogger(DispatchAgainJob.class);

    private final DispatchService dispatch;
    private final Clock clock;

    DispatchAgainJob(DispatchService dispatch, Clock clock) {
        this.dispatch = dispatch;
        this.clock = clock;
    }

    /** One run of the job; tests drive it without the scheduler. */
    @Scheduled(fixedDelayString = "${dropoff.dispatch.dispatch-again-interval:10s}")
    void run() {
        // Each call is its own transaction, so a failed dispatch rolls back only that order. Its id stays in `tried`,
        // so the next call steps past it instead of picking the same oldest row again.
        SequencedSet<Long> tried = new LinkedHashSet<>();
        Instant end = clock.instant().plus(MAX_RUN_TIME);
        while (tried.size() < MAX_FAILED_PER_RUN && clock.instant().isBefore(end)) {
            int before = tried.size();
            try {
                if (!dispatch.dispatchNextWaiting(tried)) {
                    return;
                }
            } catch (RuntimeException e) {
                if (tried.size() == before) {
                    log.warn("Dispatch-again run stopped: could not pick an order", e);
                    return;
                }
                log.warn("Dispatch of order {} failed; skipping it for this run", tried.getLast(), e);
            }
        }
    }
}
