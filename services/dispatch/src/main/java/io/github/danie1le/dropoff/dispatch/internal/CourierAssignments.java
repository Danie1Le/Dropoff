package io.github.danie1le.dropoff.dispatch.internal;

import io.github.danie1le.dropoff.contracts.CourierUnassigned;
import io.github.danie1le.dropoff.dispatch.internal.CourierRequests.CurrentDelivery;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The work a courier holds in dispatch, and its release when they go OFFLINE (M3-4, ticket #11 points 9 and 10, ticket
 * #85). The caller holds the courier's row lock, so these run in the lock order every offer command uses: courier,
 * then offer, then {@code dispatch_orders}.
 */
@Component
class CourierAssignments {

    private final JdbcClient jdbc;
    private final ApplicationEventPublisher events;
    private final DispatchMetrics metrics;

    CourierAssignments(JdbcClient jdbc, ApplicationEventPublisher events, DispatchMetrics metrics) {
        this.jdbc = jdbc;
        this.events = events;
        this.metrics = metrics;
    }

    /** An open offer that going OFFLINE closed, and how it closed. */
    private record Closed(long orderId, OfferStatus status) {}

    /** The courier's undelivered order; of two (ticket #85), the one they carry. */
    Optional<CurrentDelivery> currentDelivery(long courierId) {
        return jdbc.sql(
                        "SELECT order_id, status = 'PICKED_UP' AS picked_up, merchant_name, merchant_address, pickup_lat,"
                                + " pickup_lng, delivery_address, delivery_lat, delivery_lng FROM dispatch_orders"
                                + " WHERE courier_id = ? AND status IN ('ASSIGNED', 'PICKED_UP')"
                                + " ORDER BY picked_up DESC, ready_at, order_id LIMIT 1")
                .param(courierId)
                .query((rs, row) -> new CurrentDelivery(
                        rs.getLong("order_id"),
                        rs.getBoolean("picked_up"),
                        rs.getString("merchant_name"),
                        rs.getString("merchant_address"),
                        rs.getDouble("pickup_lat"),
                        rs.getDouble("pickup_lng"),
                        rs.getString("delivery_address"),
                        rs.getDouble("delivery_lat"),
                        rs.getDouble("delivery_lng")))
                .optional();
    }

    /** Whether the courier has an offer they can still answer. */
    @Transactional(propagation = Propagation.MANDATORY)
    boolean hasOpenOffer(long courierId) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM offers WHERE courier_id = ? AND status = 'OFFERED'"
                        + " AND expires_at > now())")
                .param(courierId)
                .query(Boolean.class)
                .single();
    }

    /**
     * Whether the courier has picked up an order that is not delivered yet. Locks the courier's open {@code
     * dispatch_orders} rows first, so a pickup still in flight is waited for and then seen, not missed (ticket #85).
     */
    @Transactional(propagation = Propagation.MANDATORY)
    boolean hasActiveDelivery(long courierId) {
        return jdbc.sql(
                        "SELECT status FROM dispatch_orders WHERE courier_id = ? AND status IN ('ASSIGNED', 'PICKED_UP')"
                                + " FOR UPDATE")
                .param(courierId)
                .query(String.class)
                .list()
                .contains("PICKED_UP");
    }

    /**
     * Couriers who hold an ASSIGNED order and have sent no location since {@code cutoff}, longest silent first (ticket
     * #236). Nothing is locked, so the caller checks {@link Courier#silentSince} again under the courier's row lock.
     */
    List<Long> silentCouriers(Instant cutoff, int limit) {
        return jdbc.sql(
                        "SELECT c.id FROM couriers c WHERE c.updated_at <= ? AND EXISTS (SELECT 1 FROM dispatch_orders d"
                                + " WHERE d.courier_id = c.id AND d.status = 'ASSIGNED') ORDER BY c.updated_at, c.id LIMIT ?")
                .params(Timestamp.from(cutoff), limit)
                .query(Long.class)
                .list();
    }

    /**
     * Releases what a courier going OFFLINE holds. An open offer closes as DECLINED, since the courier has said they
     * will not take it, or as TIMED_OUT if it had already expired, the status the timeout job would give it. An ASSIGNED order goes back to WAITING with no courier, and {@link
     * CourierUnassigned} is published for the order module, carrying the accepted offer it undoes.
     *
     * @return the orders to dispatch again once the caller's transaction commits
     */
    @Transactional(propagation = Propagation.MANDATORY)
    List<Long> releaseForOffline(long courierId, Instant now) {
        List<Long> released = new ArrayList<>();
        List<Closed> closed = jdbc.sql(
                        "UPDATE offers"
                                + " SET status = CASE WHEN expires_at > now() THEN 'DECLINED' ELSE 'TIMED_OUT' END,"
                                + " responded_at = now() WHERE courier_id = ? AND status = 'OFFERED' RETURNING order_id, status")
                .param(courierId)
                .query((rs, row) -> new Closed(rs.getLong("order_id"), OfferStatus.valueOf(rs.getString("status"))))
                .list();
        for (Closed offer : closed) {
            metrics.offerAnswered(offer.status());
            released.add(offer.orderId());
        }
        List<Long> unassigned = jdbc.sql("UPDATE dispatch_orders SET status = 'WAITING', courier_id = NULL"
                        + " WHERE courier_id = ? AND status = 'ASSIGNED' RETURNING order_id")
                .param(courierId)
                .query(Long.class)
                .list();
        for (long orderId : unassigned) {
            events.publishEvent(new CourierUnassigned(
                    UUID.randomUUID(), orderId, courierId, acceptedOffer(orderId, courierId), now));
        }
        released.addAll(unassigned);
        return released;
    }

    /** The offer the courier accepted for the order; an ASSIGNED order always has one. */
    private long acceptedOffer(long orderId, long courierId) {
        return jdbc.sql("SELECT id FROM offers WHERE order_id = ? AND courier_id = ? AND status = 'ACCEPTED'"
                        + " ORDER BY id DESC LIMIT 1")
                .params(orderId, courierId)
                .query(Long.class)
                .single();
    }
}
