package io.github.danie1le.dropoff.common;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaOperations;
import org.springframework.modulith.events.FailedEventPublications;
import org.springframework.modulith.events.ResubmissionOptions;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Events in the outbox that have not reached Kafka yet: sends the refused ones again, and shows how many wait and for
 * how long (ADR-0006).
 *
 * <p>Only a FAILED publication is sent again, not one that may still be on its way. One left behind in another status
 * for 5 minutes becomes FAILED through {@code spring.modulith.events.staleness} in {@code application.yml}. Each is
 * claimed in the database first, which keeps two instances from sending the same one. A duplicate is still possible,
 * when both read it as failed at the same moment or when a send waited over 5 minutes for a thread; consumers skip it.
 *
 * <p>{@code dropoff_unsent_events} and {@code dropoff_oldest_unsent_event_age_seconds} count every publication not yet
 * completed, those on their way included. Both come from one query, cached for {@code dropoff.metrics.gauge-max-age}.
 */
@Component
class UnsentEvents {

    /** Younger events are left alone. The producer itself retries a send for up to 2 minutes. */
    static final Duration MIN_AGE = Duration.ofMinutes(3);

    /** The most events one run sends again, and the most that may wait for a thread, so new events get their turn. */
    static final int MAX_PER_RUN = 100;

    private static final Logger log = LoggerFactory.getLogger(UnsentEvents.class);

    private final FailedEventPublications failed;
    private final KafkaOperations<?, ?> kafka;

    UnsentEvents(
            FailedEventPublications failed,
            KafkaOperations<?, ?> kafka,
            MeterRegistry meters,
            JdbcClient jdbc,
            Clock clock,
            @Value("${dropoff.metrics.gauge-max-age:15s}") Duration gaugeMaxAge) {
        this.failed = failed;
        this.kafka = kafka;

        // Gauges hold their state object weakly; strongReference keeps this local snapshot alive for the app's life.
        CachedSnapshot<Unsent> snapshot = new CachedSnapshot<>(() -> unsent(jdbc), gaugeMaxAge, clock);
        Gauge.builder("dropoff.unsent.events", snapshot, s -> s.read(Unsent::events))
                .description("Events not sent to Kafka yet")
                .strongReference(true)
                .register(meters);
        Gauge.builder("dropoff.oldest.unsent.event.age", snapshot, s -> s.read(Unsent::oldestAgeSeconds))
                .description("How long the oldest event not sent to Kafka has waited")
                .strongReference(true)
                .baseUnit("seconds")
                .register(meters);
    }

    /**
     * Sends failed events again, oldest first. A send that fails again is picked up by a later run.
     *
     * <p>A send to a topic the producer knows nothing about holds its thread and a database connection for {@code
     * max.block.ms}, and a run of those would take every connection from the API. So a run first asks for each topic,
     * which waits here instead, and is skipped if Kafka does not answer. Topics already known are answered from memory.
     */
    @Scheduled(fixedDelay = 15, timeUnit = TimeUnit.SECONDS)
    void sendAgain() {
        try {
            KafkaConfig.SOURCE_TOPICS.forEach(kafka::partitionsFor);
        } catch (RuntimeException e) {
            log.warn("Kafka did not answer, so no unsent event was sent again: {}", e.toString());
            return;
        }
        failed.resubmit(ResubmissionOptions.defaults()
                .withMinAge(MIN_AGE)
                .withBatchSize(MAX_PER_RUN)
                .withMaxInFlight(MAX_PER_RUN));
    }

    private record Unsent(long events, double oldestAgeSeconds) {}

    private static Unsent unsent(JdbcClient jdbc) {
        return jdbc.sql("SELECT count(*) AS events,"
                        + " coalesce(extract(epoch FROM now() - min(publication_date)), 0) AS oldest_age"
                        + " FROM event_publication WHERE completion_date IS NULL")
                .query((rs, row) -> new Unsent(rs.getLong("events"), rs.getDouble("oldest_age")))
                .single();
    }
}
