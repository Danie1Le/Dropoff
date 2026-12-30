package io.github.danie1le.dropoff.dispatch.internal;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

class DispatchAgainJobTest {

    /** The offer-timeout job shares the thread, so a queue that never empties must not keep it (ticket #235). */
    @Test
    @Timeout(10)
    void stopsPickingOrdersAfterFiveSeconds() {
        AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2026-12-30T12:00:00Z"));
        Clock clock = mock(Clock.class);
        when(clock.instant()).thenAnswer(call -> now.get());
        DispatchService dispatch = mock(DispatchService.class);
        // Every pick sends an offer and takes 2 s.
        when(dispatch.dispatchNextWaiting(any())).thenAnswer(call -> {
            now.updateAndGet(time -> time.plus(Duration.ofSeconds(2)));
            return true;
        });

        new DispatchAgainJob(dispatch, clock).run();

        verify(dispatch, times(3)).dispatchNextWaiting(any());
    }
}
