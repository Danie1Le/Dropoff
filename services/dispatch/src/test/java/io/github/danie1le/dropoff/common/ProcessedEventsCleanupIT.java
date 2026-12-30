package io.github.danie1le.dropoff.common;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.danie1le.dropoff.DispatchTestcontainers;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

/** The cleanup runs in dispatch-service too (ticket #238); order-service's test of the same name covers batches. */
@SpringBootTest
@Import(DispatchTestcontainers.class)
@Transactional
class ProcessedEventsCleanupIT {

    @Test
    void deletesOldRowsAndStillSkipsARepeatOfANewerEvent(
            @Autowired ProcessedEventsCleanup cleanup, @Autowired JdbcClient jdbc) {
        UUID old = UUID.randomUUID();
        UUID newer = UUID.randomUUID();
        assertThat(process(jdbc, old, Duration.ofDays(15))).isTrue();
        assertThat(process(jdbc, newer, Duration.ofDays(13))).isTrue();

        cleanup.run();

        assertThat(process(jdbc, old, Duration.ZERO)).as("forgotten").isTrue();
        assertThat(process(jdbc, newer, Duration.ZERO)).isFalse();
    }

    /** Handles the event on a clock that runs {@code ago} behind; returns whether its work ran. */
    private static boolean process(JdbcClient jdbc, UUID eventId, Duration ago) {
        Clock clock = Clock.offset(Clock.systemUTC(), ago.negated());
        return new ProcessedEvents(jdbc, clock).runOnce("cleanup-test", eventId, () -> {});
    }
}
