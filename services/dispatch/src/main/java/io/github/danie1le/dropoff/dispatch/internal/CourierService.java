package io.github.danie1le.dropoff.dispatch.internal;

import io.github.danie1le.dropoff.common.DbClock;
import io.github.danie1le.dropoff.dispatch.internal.CourierRequests.CurrentDelivery;
import io.github.danie1le.dropoff.web.DomainException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/** Couriers, their status and their location (tickets #12, #42). Keeps the Redis geo set in step with Postgres. */
@Service
class CourierService {

    private static final Logger log = LoggerFactory.getLogger(CourierService.class);

    private final CourierRepository couriers;
    private final CourierGeoIndex geoIndex;
    private final CourierAssignments assignments;
    private final DispatchService dispatch;
    private final CourierLocationStream locations;
    private final TransactionTemplate transaction;
    private final Clock clock;

    CourierService(
            CourierRepository couriers,
            CourierGeoIndex geoIndex,
            CourierAssignments assignments,
            DispatchService dispatch,
            CourierLocationStream locations,
            TransactionTemplate transaction,
            Clock clock) {
        this.couriers = couriers;
        this.geoIndex = geoIndex;
        this.assignments = assignments;
        this.dispatch = dispatch;
        this.locations = locations;
        this.transaction = transaction;
        this.clock = clock;
    }

    @Transactional
    Courier create(String name) {
        return couriers.save(new Courier(name.trim(), DbClock.now(clock)));
    }

    @Transactional(readOnly = true)
    Courier get(long id) {
        return couriers.findById(id).orElseThrow(() -> notFound(id));
    }

    /** The order the courier accepted and has not delivered yet, or empty when there is none (ticket #236). */
    @Transactional(readOnly = true)
    Optional<CurrentDelivery> currentDelivery(long id) {
        get(id);
        return assignments.currentDelivery(id);
    }

    /**
     * AVAILABLE offers the courier the oldest waiting order in range, which makes them BUSY, or else adds them to the
     * geo set at their last location (ticket #235). Asking again while that offer is open changes nothing. OFFLINE
     * removes them and releases what they hold (M3-4, ticket #85): an open offer is declined (TIMED_OUT if it has expired), an ASSIGNED order is unassigned, and
     * a picked-up order refuses the change with 409 {@code COURIER_HAS_ACTIVE_DELIVERY}. Released orders are dispatched again after the change
     * commits, each in its own transaction, so a failed dispatch cannot undo it; it is logged and the dispatch-again
     * job retries the order.
     */
    Courier changeStatus(long id, CourierStatus requested) {
        Changed changed = Objects.requireNonNull(transaction.execute(status -> changeAndRelease(id, requested)));
        dispatchAgain(changed.released());
        return changed.courier();
    }

    private void dispatchAgain(List<Long> released) {
        for (long orderId : released) {
            try {
                dispatch.dispatch(orderId);
            } catch (RuntimeException e) {
                log.warn(
                        "Dispatch of order {} after its courier went OFFLINE failed; the dispatch-again job will"
                                + " retry it",
                        orderId,
                        e);
            }
        }
    }

    /**
     * Takes back the ASSIGNED orders of a courier who has sent no location since {@code cutoff}, as if they had gone
     * OFFLINE, and dispatches them again after the commit (ticket #236). Does nothing if a location arrived meanwhile.
     *
     * <p>A picked-up order is never taken: a pickup still in flight is waited for and then seen. A courier who carries
     * one stays BUSY with it and loses only the orders they have not picked up.
     */
    void takeBackIfSilent(long id, Instant cutoff) {
        dispatchAgain(Objects.requireNonNull(transaction.execute(status -> releaseIfSilent(id, cutoff))));
    }

    private List<Long> releaseIfSilent(long id, Instant cutoff) {
        Courier courier = lockedOrThrow(id);
        if (!courier.silentSince(cutoff)) {
            return List.of();
        }
        Instant now = DbClock.now(clock);
        boolean carrying = assignments.hasActiveDelivery(id);
        List<Long> released = assignments.releaseForOffline(id, now);
        if (!carrying) {
            courier.timeOut(now);
            syncGeoIndex(courier);
        }
        log.info("Courier {} has sent no location since {}; took back orders {}", id, cutoff, released);
        return released;
    }

    private record Changed(Courier courier, List<Long> released) {}

    private Changed changeAndRelease(long id, CourierStatus requested) {
        Courier courier = lockedOrThrow(id);
        // A client that lost the answer to going AVAILABLE asks again; it gets the same answer, not a 409.
        if (requested == CourierStatus.AVAILABLE
                && courier.status() == CourierStatus.BUSY
                && assignments.hasOpenOffer(id)) {
            return new Changed(courier, List.of());
        }
        Instant now = DbClock.now(clock);
        boolean offline = requested == CourierStatus.OFFLINE;
        boolean wasOffline = courier.status() == CourierStatus.OFFLINE;
        courier.changeStatus(requested, offline && assignments.hasActiveDelivery(id), now);
        List<Long> released = offline ? assignments.releaseForOffline(id, now) : List.of();
        if (wasOffline) {
            offerOldestWaiting(courier, now);
        }
        syncGeoIndex(courier);
        return new Changed(courier, released);
    }

    /**
     * Always saved; also moves the courier in the geo set while AVAILABLE (ticket #12 as amended by #42). Otherwise it
     * ZREMs the courier, which is idempotent and clears a member left behind by a failed or reordered write. A courier
     * delivering an order also streams the location to its customer, throttled (M4-2).
     */
    @Transactional
    Courier moveTo(long id, Position position) {
        Courier courier = lockedOrThrow(id);
        Instant now = DbClock.now(clock);
        courier.moveTo(position, now);
        syncGeoIndex(courier);
        locations.publishAfterCommit(id, position, now);
        return courier;
    }

    /**
     * The courier, locked until the caller's transaction ends. Offer commands lock the courier before the offer, the
     * same order as dispatch's claim, so the two never deadlock.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    Courier lock(long id) {
        return lockedOrThrow(id);
    }

    /**
     * Frees a courier locked with {@link #lock} after they decline an offer or deliver an order: they are offered the
     * oldest waiting order in range, or go back in the geo set when there is none (ticket #235).
     */
    @Transactional(propagation = Propagation.MANDATORY)
    void release(Courier courier) {
        Instant now = DbClock.now(clock);
        courier.release(now);
        offerOldestWaiting(courier, now);
        syncGeoIndex(courier);
    }

    /**
     * Runs before the courier's AVAILABLE status commits, so an order that has just become READY cannot claim them ahead
     * of one that has waited longer.
     */
    private void offerOldestWaiting(Courier courier, Instant now) {
        if (courier.status() == CourierStatus.AVAILABLE
                && dispatch.offerOldestWaiting(courier.id(), courier.position().orElseThrow(), now)) {
            courier.takeOffer(now);
        }
    }

    /**
     * Makes a courier locked with {@link #lock} BUSY again with the order they picked up, and takes them out of the geo
     * set (ticket #85).
     */
    @Transactional(propagation = Propagation.MANDATORY)
    void resumeDelivery(Courier courier) {
        courier.resumeDelivery(DbClock.now(clock));
        syncGeoIndex(courier);
    }

    /**
     * Takes a courier locked by the offer-timeout job off work: they let an offer expire, so they go OFFLINE (ticket
     * #11, point 8).
     */
    @Transactional(propagation = Propagation.MANDATORY)
    void timeOut(long id) {
        Courier courier = lockedOrThrow(id);
        courier.timeOut(DbClock.now(clock));
        syncGeoIndex(courier);
    }

    private void syncGeoIndex(Courier courier) {
        if (courier.status() == CourierStatus.AVAILABLE) {
            // CourierStatus.change never yields AVAILABLE without a location.
            geoIndex.addAfterCommit(courier.id(), courier.position().orElseThrow());
        } else {
            geoIndex.removeAfterCommit(courier.id());
        }
    }

    private Courier lockedOrThrow(long id) {
        return couriers.findByIdForUpdate(id).orElseThrow(() -> notFound(id));
    }

    private static DomainException notFound(long id) {
        return new DomainException(
                DomainException.Category.NOT_FOUND, "COURIER_NOT_FOUND", "Courier " + id + " does not exist.");
    }
}
