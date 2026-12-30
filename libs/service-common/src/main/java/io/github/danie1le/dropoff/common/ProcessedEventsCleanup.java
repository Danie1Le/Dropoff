package io.github.danie1le.dropoff.common;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Keeps {@code processed_events} a bounded size (ticket #238): every hour it deletes the rows older than {@link #KEEP}.
 *
 * <p>A row outlives its record in {@code order-events} or {@code courier-events}: those keep a record for 7 days, or up
 * to 14 when it is the first in its segment, and the row is written after it. A dead-letter topic replayed by hand can
 * send an event again later than that, so a handler must also be safe to run twice.
 *
 * <p>The cutoff comes from the clock {@link ProcessedEvents} writes with, not the database's.
 */
@Component
class ProcessedEventsCleanup {

    static final Duration KEEP = Duration.ofDays(14);

    /** Rows per statement. Each statement is its own transaction, so locks are held for milliseconds. */
    static final int BATCH_SIZE = 1_000;

    /** The most batches one run deletes, since the service's other jobs wait for this one's thread. */
    static final int MAX_BATCHES = 100;

    private final JdbcClient jdbc;
    private final Clock clock;

    ProcessedEventsCleanup(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** One run of the job; tests drive it without the scheduler. */
    @Scheduled(fixedDelay = 1, timeUnit = TimeUnit.HOURS)
    void run() {
        Timestamp cutoff = Timestamp.from(DbClock.now(clock).minus(KEEP));
        for (int batch = 0; batch < MAX_BATCHES; batch++) {
            if (deleteOldest(cutoff) < BATCH_SIZE) {
                return;
            }
        }
    }

    /** Rows another instance is deleting are stepped past. ARRAY makes Postgres pick the batch once, so LIMIT holds. */
    private int deleteOldest(Timestamp cutoff) {
        return jdbc.sql("DELETE FROM processed_events WHERE ctid = ANY (ARRAY(SELECT ctid FROM processed_events"
                        + " WHERE processed_at < ? ORDER BY processed_at LIMIT ? FOR UPDATE SKIP LOCKED))")
                .params(cutoff, BATCH_SIZE)
                .update();
    }
}
