package io.github.danie1le.dropoff.order.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

import io.github.danie1le.dropoff.web.DomainException;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class OrderTest {

    private static Order order(OrderLine... lines) {
        return new Order(
                1,
                2,
                new Location("200 Lavaca St", 30.2669, -97.7466),
                List.of(lines),
                "key",
                "a".repeat(64),
                Instant.EPOCH);
    }

    @Test
    void sumsTheLinesUpToTheLargestTotal() {
        assertThat(order(new OrderLine(1, 2, 399), new OrderLine(2, 1, 150)).totalCents())
                .isEqualTo(948);
        assertThat(order(new OrderLine(1, 1, Long.MAX_VALUE)).totalCents()).isEqualTo(Long.MAX_VALUE);
    }

    @Test
    void rejectsALineOrASumTooLargeToRepresent() {
        assertTooLarge(new OrderLine(1, 2, Long.MAX_VALUE));
        assertTooLarge(new OrderLine(1, 1, Long.MAX_VALUE), new OrderLine(2, 1, 1));
    }

    private static void assertTooLarge(OrderLine... lines) {
        assertThatExceptionOfType(DomainException.class)
                .isThrownBy(() -> order(lines))
                .satisfies(e -> {
                    assertThat(e.category()).isEqualTo(DomainException.Category.UNPROCESSABLE);
                    assertThat(e.code()).isEqualTo("ORDER_TOTAL_TOO_LARGE");
                });
    }
}
