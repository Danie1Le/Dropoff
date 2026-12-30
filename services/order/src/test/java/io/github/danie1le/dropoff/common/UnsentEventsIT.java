package io.github.danie1le.dropoff.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doCallRealMethod;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;

import io.github.danie1le.dropoff.KafkaTestSupport;
import io.github.danie1le.dropoff.TestcontainersConfiguration;
import io.github.danie1le.dropoff.contracts.Actor;
import io.github.danie1le.dropoff.contracts.OrderCancelled;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ThreadLocalRandom;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.common.KafkaException;
import org.apache.kafka.common.errors.TimeoutException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.messaging.Message;
import org.springframework.modulith.events.core.EventPublicationRegistry;
import org.springframework.modulith.events.core.Staleness;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionTemplate;

/** An event Kafka refused is sent again while the service keeps running, and shows on the gauges until then. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class UnsentEventsIT {

    @MockitoSpyBean
    private KafkaTemplate<?, ?> kafka;

    private final UnsentEvents unsent;
    private final JdbcClient jdbc;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate tx;
    private final MeterRegistry meters;
    private final EventPublicationRegistry registry;
    private final Staleness staleness;

    UnsentEventsIT(
            @Autowired UnsentEvents unsent,
            @Autowired JdbcClient jdbc,
            @Autowired ApplicationEventPublisher events,
            @Autowired TransactionTemplate tx,
            @Autowired MeterRegistry meters,
            @Autowired EventPublicationRegistry registry,
            @Autowired Staleness staleness) {
        this.unsent = unsent;
        this.jdbc = jdbc;
        this.events = events;
        this.tx = tx;
        this.meters = meters;
        this.registry = registry;
        this.staleness = staleness;
    }

    @AfterEach
    void deletePublications() {
        jdbc.sql("DELETE FROM event_publication").update();
    }

    @Test
    void aRefusedEventIsSentAgainOnceItIsThreeMinutesOld() {
        OrderCancelled event = refusedEvent();

        age("170 seconds");
        unsent.sendAgain();
        assertThat(statuses()).as("younger than 3 minutes").containsExactly("FAILED");

        age("400 seconds");
        assertThat(gauge("dropoff.unsent.events")).isOne();
        assertThat(gauge("dropoff.oldest.unsent.event.age")).isBetween(400.0, 460.0);

        unsent.sendAgain();

        KafkaTestSupport.readUntil(
                KafkaTopics.ORDER_EVENTS,
                record -> KafkaTestSupport.text(record).contains(event.eventId().toString()));
        await().atMost(Duration.ofSeconds(10))
                .untilAsserted(() -> assertThat(statuses()).isEmpty());
        assertThat(gauge("dropoff.unsent.events")).isZero();
        assertThat(gauge("dropoff.oldest.unsent.event.age")).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"PUBLISHED", "PROCESSING", "RESUBMITTED"})
    void anEventLeftBehindInAnotherStatusCountsAsFailedAfterFiveMinutes(String status) {
        refusedEvent();
        jdbc.sql("UPDATE event_publication SET status = ?").param(status).update();

        age("4 minutes");
        registry.markStalePublicationsFailed(staleness);
        assertThat(statuses()).containsExactly(status);

        age("6 minutes");
        registry.markStalePublicationsFailed(staleness);
        assertThat(statuses()).containsExactly("FAILED");
    }

    @Test
    void nothingIsSentAgainWhileKafkaDoesNotAnswer() {
        refusedEvent();
        age("10 minutes");
        doThrow(new TimeoutException("Topic order-events not present in metadata after 5000 ms."))
                .when(kafka)
                .partitionsFor(anyString());

        unsent.sendAgain();

        assertThat(statuses()).containsExactly("FAILED");
    }

    @Test
    void aSendHoldsItsThreadForAtMostFiveSeconds() {
        assertThat(kafka.getProducerFactory().getConfigurationProperties())
                .hasEntrySatisfying(
                        ProducerConfig.MAX_BLOCK_MS_CONFIG,
                        ms -> assertThat(ms.toString()).isEqualTo("5000"));
    }

    /** Publishes an event that Kafka refuses, and waits until it is FAILED. Later sends reach Kafka. */
    private OrderCancelled refusedEvent() {
        OrderCancelled event = new OrderCancelled(
                UUID.randomUUID(),
                ThreadLocalRandom.current().nextLong(1_000_000_000L, Long.MAX_VALUE),
                1,
                Actor.SYSTEM,
                Instant.now().truncatedTo(ChronoUnit.MICROS));
        doReturn(CompletableFuture.failedFuture(new KafkaException("Kafka is down")))
                .when(kafka)
                .send(any(Message.class));
        tx.executeWithoutResult(status -> events.publishEvent(event));
        await().atMost(Duration.ofSeconds(10))
                .untilAsserted(() -> assertThat(statuses()).containsExactly("FAILED"));
        doCallRealMethod().when(kafka).send(any(Message.class));
        return event;
    }

    /** Moves both dates: Spring Modulith sets the second one on a new row too, and staleness counts from it. */
    private void age(String interval) {
        jdbc.sql("UPDATE event_publication SET publication_date = now() - ?::interval,"
                        + " last_resubmission_date = now() - ?::interval")
                .params(interval, interval)
                .update();
    }

    private List<String> statuses() {
        return jdbc.sql("SELECT status FROM event_publication")
                .query(String.class)
                .list();
    }

    private double gauge(String name) {
        return meters.get(name).gauge().value();
    }
}
