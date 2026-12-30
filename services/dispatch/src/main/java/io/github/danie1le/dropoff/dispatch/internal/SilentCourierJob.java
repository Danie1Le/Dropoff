package io.github.danie1le.dropoff.dispatch.internal;

import io.github.danie1le.dropoff.common.DbClock;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Takes an order back when its courier disappears before the pickup (ticket #236). Every 30 s it looks for couriers who
 * hold an ASSIGNED order and have sent no location for {@link #SILENCE}: each becomes OFFLINE and their order is
 * dispatched again, one courier per transaction. One that fails is logged and tried again in the next run.
 *
 * <p>The limit and the locations are both timed by this service's clock, never the database's.
 *
 * <p>After an outage every courier looks silent until their next location gets through. So the first run waits for
 * {@link #SILENCE}, and nothing is taken back until that long after the last run that could not read the database.
 */
@Component
class SilentCourierJob {

    /** How long a courier who has not picked up yet may send no location. */
    static final Duration SILENCE = Duration.ofMinutes(5);

    /**
     * The most couriers one run takes. It also stops after {@link DispatchAgainJob#MAX_RUN_TIME}: the other dispatch jobs
     * wait for this one's thread.
     */
    static final int MAX_PER_RUN = 50;

    private static final Logger log = LoggerFactory.getLogger(SilentCourierJob.class);

    private final CourierAssignments assignments;
    private final CourierService couriers;
    private final Clock clock;

    /** Nothing is taken back before this; moved on by every run that fails to read the database. */
    private Instant quietUntil = Instant.MIN;

    SilentCourierJob(CourierAssignments assignments, CourierService couriers, Clock clock) {
        this.assignments = assignments;
        this.couriers = couriers;
        this.clock = clock;
    }

    /** One run of the job; tests drive it without the scheduler. */
    @Scheduled(initialDelayString = "5m", fixedDelayString = "${dropoff.dispatch.silent-courier-interval:30s}")
    void run() {
        Instant start = DbClock.now(clock);
        Instant cutoff = start.minus(SILENCE);
        List<Long> silent;
        try {
            // Also read while quiet, so an outage that goes on keeps moving quietUntil.
            silent = assignments.silentCouriers(cutoff, MAX_PER_RUN);
        } catch (RuntimeException e) {
            // Not from start: the query may have waited long for a connection.
            quietUntil = DbClock.now(clock).plus(SILENCE);
            log.warn("Could not look for silent couriers; taking no order back before {}", quietUntil, e);
            return;
        }
        if (start.isBefore(quietUntil)) {
            return;
        }
        Instant end = start.plus(DispatchAgainJob.MAX_RUN_TIME);
        for (long courierId : silent) {
            if (!clock.instant().isBefore(end)) {
                return;
            }
            try {
                couriers.takeBackIfSilent(courierId, cutoff);
            } catch (RuntimeException e) {
                log.warn("Taking back the orders of silent courier {} failed; the next run tries again", courierId, e);
            }
        }
    }
}
