package io.github.danie1le.dropoff.dispatch.internal;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;

class SilentCourierJobTest {

    private final AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2026-12-30T12:00:00Z"));
    private final Clock clock = mock(Clock.class);
    private final CourierAssignments assignments = mock(CourierAssignments.class);
    private final CourierService couriers = mock(CourierService.class);
    private final SilentCourierJob job = new SilentCourierJob(assignments, couriers, clock);

    @BeforeEach
    void moveTheClockByHand() {
        when(clock.instant()).thenAnswer(call -> now.get());
    }

    private void advance(Duration duration) {
        now.updateAndGet(time -> time.plus(duration));
    }

    /** The offer-timeout job shares the thread, so a slow Redis must not keep it (ticket #236). */
    @Test
    void takesNoFurtherCourierAfterFiveSeconds() {
        when(assignments.silentCouriers(any(), anyInt())).thenReturn(List.of(1L, 2L, 3L, 4L, 5L));
        doAnswer(call -> {
                    advance(Duration.ofSeconds(2));
                    return null;
                })
                .when(couriers)
                .takeBackIfSilent(anyLong(), any());

        job.run();

        verify(couriers, times(3)).takeBackIfSilent(anyLong(), any());
    }

    /** The wait counts from the last failure, so a long outage does not use it up before the database returns. */
    @Test
    void staysQuietForFiveMinutesAfterTheLastFailedQuery() {
        when(assignments.silentCouriers(any(), anyInt()))
                .thenThrow(new DataAccessResourceFailureException("Postgres is down"))
                .thenThrow(new DataAccessResourceFailureException("Postgres is down"))
                .thenReturn(List.of(1L));
        job.run();
        advance(Duration.ofMinutes(4));
        job.run();

        advance(Duration.ofMinutes(5).minusSeconds(1));
        job.run();
        verify(couriers, never()).takeBackIfSilent(anyLong(), any());

        advance(Duration.ofSeconds(1));
        job.run();
        verify(couriers).takeBackIfSilent(eq(1L), any());
    }
}
