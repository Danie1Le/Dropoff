package io.github.danie1le.dropoff.common;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.danie1le.dropoff.TestcontainersConfiguration;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

/** Processed events are forgotten after 14 days, and not before (ticket #238). */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class ProcessedEventsCleanupIT {

    private static final String GROUP = "cleanup-test";

    private final ProcessedEventsCleanup cleanup;
    private final JdbcClient jdbc;

    ProcessedEventsCleanupIT(@Autowired ProcessedEventsCleanup cleanup, @Autowired JdbcClient jdbc) {
        this.cleanup = cleanup;
        this.jdbc = jdbc;
    }

    /** Handles the event on a clock that runs {@code ago} behind; returns whether its work ran. */
    private boolean process(UUID eventId, Duration ago) {
        Clock clock = Clock.offset(Clock.systemUTC(), ago.negated());
        return new ProcessedEvents(jdbc, clock).runOnce(GROUP, eventId, () -> {});
    }

    private int rows() {
        return jdbc.sql("SELECT count(*) FROM processed_events WHERE consumer_group = ?")
                .param(GROUP)
                .query(Integer.class)
                .single();
    }

    @Test
    void deletesOnlyRowsOlderThanFourteenDaysAndStillSkipsARepeatOfTheRest() {
        UUID recent = UUID.randomUUID();
        UUID almost = UUID.randomUUID();
        process(UUID.randomUUID(), Duration.ofDays(30));
        process(UUID.randomUUID(), Duration.ofDays(14).plusMinutes(1));
        process(almost, Duration.ofDays(14).minusMinutes(1));
        process(recent, Duration.ZERO);

        cleanup.run();

        assertThat(rows()).isEqualTo(2);
        assertThat(process(almost, Duration.ZERO)).isFalse();
        assertThat(process(recent, Duration.ZERO)).isFalse();
    }

    @Test
    void aRunDeletesManyBatchesAndLeavesTheRestToTheNext() {
        jdbc.sql("INSERT INTO processed_events (consumer_group, event_id, processed_at)"
                        + " SELECT ?, gen_random_uuid(), now() - interval '15 days' FROM generate_series(1, ?)")
                .params(GROUP, ProcessedEventsCleanup.MAX_BATCHES * ProcessedEventsCleanup.BATCH_SIZE + 1)
                .update();

        cleanup.run();
        assertThat(rows()).isEqualTo(1);

        cleanup.run();
        assertThat(rows()).isZero();
    }
}
