package io.github.danie1le.dropoff.dispatch.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

import io.github.danie1le.dropoff.DispatchTestcontainers;
import io.github.danie1le.dropoff.dispatch.DispatchFixtures;
import io.github.danie1le.dropoff.web.DomainException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.geo.Point;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * A courier who becomes free is offered the order in range that has waited longest (ticket #235), against real Postgres
 * and Redis. The races need real commits, so nothing is rolled back: each test deletes its rows and takes its couriers
 * out of the geo set.
 */
@SpringBootTest
@Import(DispatchTestcontainers.class)
class FreedCourierIT {

    private final DispatchService dispatch;
    private final DispatchAgainJob job;
    private final DeliveryService delivery;
    private final OfferService offers;
    private final CourierService couriers;
    private final StringRedisTemplate redis;
    private final JdbcClient jdbc;
    private final TransactionTemplate transaction;
    private final List<Long> orderIds = new ArrayList<>();
    private final List<Long> courierIds = new ArrayList<>();

    FreedCourierIT(
            @Autowired DispatchService dispatch,
            @Autowired DispatchAgainJob job,
            @Autowired DeliveryService delivery,
            @Autowired OfferService offers,
            @Autowired CourierService couriers,
            @Autowired StringRedisTemplate redis,
            @Autowired JdbcClient jdbc,
            @Autowired TransactionTemplate transaction) {
        this.dispatch = dispatch;
        this.job = job;
        this.delivery = delivery;
        this.offers = offers;
        this.couriers = couriers;
        this.redis = redis;
        this.jdbc = jdbc;
        this.transaction = transaction;
    }

    @AfterEach
    void deleteCreatedRows() {
        DispatchFixtures.deleteOrders(jdbc, orderIds);
        if (!courierIds.isEmpty()) {
            redis.opsForGeo()
                    .remove(
                            CourierGeoIndex.KEY,
                            courierIds.stream().map(String::valueOf).toArray(String[]::new));
            jdbc.sql("DELETE FROM couriers WHERE id IN (:ids)")
                    .param("ids", courierIds)
                    .update();
        }
        orderIds.clear();
        courierIds.clear();
    }

    /** A WAITING order at the test shop that became READY {@code minutesAgo}. */
    private long orderWaiting(int minutesAgo) {
        long orderId = DispatchFixtures.waitingOrder(jdbc);
        orderIds.add(orderId);
        jdbc.sql("UPDATE dispatch_orders SET ready_at = now() - make_interval(mins => ?) WHERE order_id = ?")
                .params(minutesAgo, orderId)
                .update();
        return orderId;
    }

    /** An OFFLINE courier standing at the shop. */
    private long offlineCourier() {
        long id = couriers.create("Carla").id();
        courierIds.add(id);
        couriers.moveTo(id, new Position(30.2680, -97.7431));
        return id;
    }

    private record Offered(long courierId, long orderId, long offerId) {}

    /** A courier at the shop who was offered an order that became READY {@code minutesAgo}, with no other order waiting. */
    private Offered offered(int minutesAgo) {
        long courierId = offlineCourier();
        couriers.changeStatus(courierId, CourierStatus.AVAILABLE);
        long orderId = orderWaiting(minutesAgo);
        assertThat(dispatch.dispatch(orderId)).isTrue();
        long offerId = jdbc.sql("SELECT id FROM offers WHERE order_id = ? AND courier_id = ?")
                .params(orderId, courierId)
                .query(Long.class)
                .single();
        return new Offered(courierId, orderId, offerId);
    }

    /** A courier at the shop carrying an order they accepted. */
    private Offered carrying() {
        Offered o = offered(0);
        offers.accept(o.courierId(), o.offerId());
        delivery.pickedUp(o.orderId(), o.courierId());
        return o;
    }

    private void pastOffer(long orderId, long courierId, int minutesAgo) {
        jdbc.sql("INSERT INTO offers (order_id, courier_id, status, offered_at, expires_at, responded_at)"
                        + " VALUES (:order, :courier, 'DECLINED', now() - make_interval(mins => :ago),"
                        + " now() - make_interval(mins => :ago) + interval '30 seconds', now())")
                .param("order", orderId)
                .param("courier", courierId)
                .param("ago", minutesAgo)
                .update();
    }

    private String courierStatus(long courierId) {
        return jdbc.sql("SELECT status FROM couriers WHERE id = ?")
                .param(courierId)
                .query(String.class)
                .single();
    }

    private boolean inGeoSet(long courierId) {
        return redis.opsForZSet().score(CourierGeoIndex.KEY, Long.toString(courierId)) != null;
    }

    /** The orders the courier holds an open offer for. */
    private List<Long> openOffersTo(long courierId) {
        return jdbc.sql("SELECT order_id FROM offers WHERE courier_id = ? AND status = 'OFFERED'")
                .param(courierId)
                .query(Long.class)
                .list();
    }

    private void assertOfferedOnly(long courierId, long orderId) {
        assertThat(openOffersTo(courierId)).containsExactly(orderId);
        assertThat(courierStatus(courierId)).isEqualTo("BUSY");
        assertThat(inGeoSet(courierId)).isFalse();
    }

    private void assertBackInThePool(long courierId) {
        assertThat(openOffersTo(courierId)).isEmpty();
        assertThat(courierStatus(courierId)).isEqualTo("AVAILABLE");
        assertThat(inGeoSet(courierId)).isTrue();
    }

    @Test
    void aCourierFreedByADeliveryIsOfferedTheOldestWaitingOrder() {
        Offered done = carrying();
        orderWaiting(10);
        long oldest = orderWaiting(30);
        orderWaiting(20);

        delivery.delivered(done.orderId(), done.courierId());

        assertOfferedOnly(done.courierId(), oldest);
        Duration ttl = jdbc.sql("SELECT offered_at, expires_at FROM offers WHERE order_id = ?")
                .param(oldest)
                .query((rs, row) -> Duration.between(
                        rs.getTimestamp("offered_at").toInstant(),
                        rs.getTimestamp("expires_at").toInstant()))
                .single();
        assertThat(ttl).isEqualTo(Duration.ofSeconds(30));
    }

    /**
     * The newer order's dispatch runs as its courier is freed. A stale geo member makes that dispatch find the courier
     * and go for their row, so only the row lock and the BUSY status keep them for the older order.
     */
    @RepeatedTest(5)
    void anOrderThatBecomesReadyAtThatMomentDoesNotGetTheFreedCourier() throws Exception {
        Offered done = carrying();
        long oldest = orderWaiting(30);
        long newest = orderWaiting(0);
        redis.opsForGeo().add(CourierGeoIndex.KEY, new Point(-97.7431, 30.2680), Long.toString(done.courierId()));

        race(() -> delivery.delivered(done.orderId(), done.courierId()), () -> dispatch.dispatch(newest));

        assertOfferedOnly(done.courierId(), oldest);
    }

    /** Dispatch locks the order and then the courier; the freed courier's transaction locks them the other way round. */
    @RepeatedTest(5)
    void aDispatchOfTheSameOrderAtThatMomentSendsOneOfferAndDoesNotDeadlock() throws Exception {
        Offered done = carrying();
        long waiting = orderWaiting(30);
        redis.opsForGeo().add(CourierGeoIndex.KEY, new Point(-97.7431, 30.2680), Long.toString(done.courierId()));

        race(() -> delivery.delivered(done.orderId(), done.courierId()), () -> dispatch.dispatch(waiting));
        // Each side may step past what the other holds. The courier's next ping and the dispatch-again job then settle
        // it.
        couriers.moveTo(done.courierId(), new Position(30.2680, -97.7431));
        dispatch.dispatch(waiting);

        assertOfferedOnly(done.courierId(), waiting);
    }

    @RepeatedTest(5)
    void twoCouriersFreedAtOnceDoNotShareAnOrder() throws Exception {
        long first = offlineCourier();
        long second = offlineCourier();
        long older = orderWaiting(30);
        long newer = orderWaiting(20);

        race(
                () -> couriers.changeStatus(first, CourierStatus.AVAILABLE),
                () -> couriers.changeStatus(second, CourierStatus.AVAILABLE));

        assertThat(openOffersTo(first)).hasSize(1);
        assertThat(openOffersTo(second)).hasSize(1);
        assertThat(List.of(openOffersTo(first).getFirst(), openOffersTo(second).getFirst()))
                .containsExactlyInAnyOrder(older, newer);
    }

    @Test
    void aDeclineOffersTheOldestOtherOrderAndNotTheDeclinedOne() {
        Offered declined = offered(60);
        long next = orderWaiting(30);
        orderWaiting(20);

        offers.decline(declined.courierId(), declined.offerId());

        assertOfferedOnly(declined.courierId(), next);
    }

    @Test
    void goingAvailableOffersTheOldestWaitingOrder() {
        long courier = offlineCourier();
        orderWaiting(10);
        long oldest = orderWaiting(30);

        assertThat(couriers.changeStatus(courier, CourierStatus.AVAILABLE).status())
                .isEqualTo(CourierStatus.BUSY);

        assertOfferedOnly(courier, oldest);
    }

    /** An ignored offer sets the courier OFFLINE; they cool down and then go AVAILABLE again. */
    @Test
    void theEndOfACoolDownOffersTheOldestWaitingOrder() {
        Offered ignored = offered(60);
        long next = orderWaiting(30);
        orderWaiting(20);
        jdbc.sql("UPDATE offers SET offered_at = now() - interval '31 seconds',"
                        + " expires_at = now() - interval '1 second' WHERE id = ?")
                .param(ignored.offerId())
                .update();

        assertThat(offers.timeOutNextExpired(new HashSet<>())).isTrue();

        assertThat(courierStatus(ignored.courierId())).isEqualTo("OFFLINE");
        assertThat(openOffersTo(ignored.courierId())).isEmpty();

        couriers.changeStatus(ignored.courierId(), CourierStatus.AVAILABLE);

        assertOfferedOnly(ignored.courierId(), next);
    }

    @Test
    void anOrderIsOfferedToTheSameCourierAgainOnlyAfterFiveMinutes() {
        long recent = offlineCourier();
        long longAgo = offlineCourier();
        long orderId = orderWaiting(30);
        pastOffer(orderId, recent, 4);
        pastOffer(orderId, longAgo, 6);

        couriers.changeStatus(recent, CourierStatus.AVAILABLE);
        assertBackInThePool(recent);

        couriers.changeStatus(longAgo, CourierStatus.AVAILABLE);
        assertOfferedOnly(longAgo, orderId);
    }

    @Test
    void withNoWaitingOrderInRangeTheCourierReturnsToThePool() {
        Offered done = carrying();
        long outOfRange = orderWaiting(30);
        // About 5.1 km north of the courier.
        jdbc.sql("UPDATE dispatch_orders SET pickup_lat = 30.3139 WHERE order_id = ?")
                .param(outOfRange)
                .update();

        delivery.delivered(done.orderId(), done.courierId());

        assertBackInThePool(done.courierId());
    }

    @Test
    void anOrderJustInsideTheRadiusIsInRange() {
        long courier = offlineCourier();
        long inRange = orderWaiting(30);
        // About 4.9 km north of the courier.
        jdbc.sql("UPDATE dispatch_orders SET pickup_lat = 30.3121 WHERE order_id = ?")
                .param(inRange)
                .update();

        couriers.changeStatus(courier, CourierStatus.AVAILABLE);

        assertOfferedOnly(courier, inRange);
    }

    @Test
    void anOrderOfferedToSomeoneElseIsSteppedPast() {
        Offered held = offered(60);
        long courier = offlineCourier();
        long next = orderWaiting(30);

        couriers.changeStatus(courier, CourierStatus.AVAILABLE);

        assertOfferedOnly(courier, next);
        assertThat(openOffersTo(held.courierId())).containsExactly(held.orderId());
    }

    @Test
    void anOrderAnotherTransactionHoldsIsSteppedPastWithoutWaiting() throws Exception {
        long courier = offlineCourier();
        long locked = orderWaiting(30);
        long next = orderWaiting(20);
        CountDownLatch holding = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<?> holder = executor.submit(() -> transaction.executeWithoutResult(status -> {
                jdbc.sql("SELECT order_id FROM dispatch_orders WHERE order_id = ? FOR UPDATE")
                        .param(locked)
                        .query(Long.class)
                        .single();
                holding.countDown();
                try {
                    release.await(20, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }));
            assertThat(holding.await(5, TimeUnit.SECONDS)).isTrue();

            executor.submit(() -> couriers.changeStatus(courier, CourierStatus.AVAILABLE))
                    .get(10, TimeUnit.SECONDS);

            assertOfferedOnly(courier, next);
            release.countDown();
            holder.get(10, TimeUnit.SECONDS);
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }

    /** Runs {@code action} while the database refuses every offer of {@code orderId}, so the freed courier's offer fails. */
    private void whileOffersFail(long orderId, Runnable action) {
        jdbc.sql("ALTER TABLE offers ADD CONSTRAINT test_refuses_offers CHECK (order_id <> " + orderId + ")")
                .update();
        try {
            action.run();
        } finally {
            jdbc.sql("ALTER TABLE offers DROP CONSTRAINT test_refuses_offers").update();
        }
    }

    @Test
    void aDeliveryCommitsWhenOfferingTheNextOrderFails() {
        Offered done = carrying();
        long waiting = orderWaiting(30);

        whileOffersFail(waiting, () -> delivery.delivered(done.orderId(), done.courierId()));

        assertThat(dispatchStatus(done.orderId())).isEqualTo("DONE");
        assertThat(dispatchStatus(waiting)).isEqualTo("WAITING");
        assertBackInThePool(done.courierId());

        job.run();

        assertOfferedOnly(done.courierId(), waiting);
    }

    @Test
    void aDeclineCommitsWhenOfferingTheNextOrderFails() {
        Offered declined = offered(60);
        long waiting = orderWaiting(30);

        whileOffersFail(waiting, () -> offers.decline(declined.courierId(), declined.offerId()));

        assertThat(offerStatus(declined.offerId())).isEqualTo("DECLINED");
        assertBackInThePool(declined.courierId());
    }

    @Test
    void goingAvailableCommitsWhenOfferingTheNextOrderFails() {
        long courier = offlineCourier();
        long waiting = orderWaiting(30);

        whileOffersFail(waiting, () -> couriers.changeStatus(courier, CourierStatus.AVAILABLE));

        assertBackInThePool(courier);
    }

    @Test
    void goingAvailableAgainWithTheOfferStillOpenGivesTheSameAnswer() {
        long courier = offlineCourier();
        long waiting = orderWaiting(30);
        couriers.changeStatus(courier, CourierStatus.AVAILABLE);

        assertThat(couriers.changeStatus(courier, CourierStatus.AVAILABLE).status())
                .isEqualTo(CourierStatus.BUSY);

        assertOfferedOnly(courier, waiting);
    }

    @Test
    void goingAvailableWithADeliveryIsStillRefused() {
        Offered o = carrying();

        assertThatThrownBy(() -> couriers.changeStatus(o.courierId(), CourierStatus.AVAILABLE))
                .isInstanceOfSatisfying(
                        DomainException.class, e -> assertThat(e.code()).isEqualTo("COURIER_BUSY"));
    }

    /**
     * The courier who picked the order up went OFFLINE before dispatch heard of it, so it is WAITING again. It is offered
     * to a freed courier in a transaction that commits while the late pickup waits for the order's row.
     */
    @Test
    void aLatePickupFreesACourierWhoWasOfferedTheOrderMeanwhile() throws Exception {
        Offered carried = offered(30);
        offers.accept(carried.courierId(), carried.offerId());
        couriers.changeStatus(carried.courierId(), CourierStatus.OFFLINE);
        long freed = offlineCourier();
        CountDownLatch offerSent = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<?> pull = executor.submit(() -> transaction.executeWithoutResult(status -> {
                couriers.changeStatus(freed, CourierStatus.AVAILABLE);
                offerSent.countDown();
                await().atMost(Duration.ofSeconds(10)).until(this::someoneWaitsOnDispatchOrders);
            }));
            assertThat(offerSent.await(5, TimeUnit.SECONDS)).isTrue();
            Future<?> pickup = executor.submit(() -> delivery.pickedUp(carried.orderId(), carried.courierId()));
            pull.get(20, TimeUnit.SECONDS);
            pickup.get(20, TimeUnit.SECONDS);
        } finally {
            executor.shutdownNow();
        }

        assertThat(dispatchStatus(carried.orderId())).isEqualTo("PICKED_UP");
        assertThat(courierStatus(carried.courierId())).isEqualTo("BUSY");
        assertThat(jdbc.sql("SELECT status FROM offers WHERE order_id = ? AND courier_id = ?")
                        .params(carried.orderId(), freed)
                        .query(String.class)
                        .single())
                .isEqualTo("WITHDRAWN");
        assertThat(openOffersTo(freed)).isEmpty();
        assertThat(courierStatus(freed)).isEqualTo("AVAILABLE");
    }

    /** Whether a session is blocked on a row lock in a statement on {@code dispatch_orders}. */
    private boolean someoneWaitsOnDispatchOrders() {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock'"
                        + " AND query LIKE '%dispatch_orders%' AND pid <> pg_backend_pid())")
                .query(Boolean.class)
                .single();
    }

    private String dispatchStatus(long orderId) {
        return jdbc.sql("SELECT status FROM dispatch_orders WHERE order_id = ?")
                .param(orderId)
                .query(String.class)
                .single();
    }

    private String offerStatus(long offerId) {
        return jdbc.sql("SELECT status FROM offers WHERE id = ?")
                .param(offerId)
                .query(String.class)
                .single();
    }

    /** Runs both on their own threads, released at the same moment, and rethrows what either threw. */
    private static void race(Runnable a, Runnable b) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch start = new CountDownLatch(1);
            List<Future<?>> futures = new ArrayList<>();
            for (Runnable task : List.of(a, b)) {
                futures.add(pool.submit(() -> {
                    start.await();
                    task.run();
                    return null;
                }));
            }
            start.countDown();
            for (Future<?> future : futures) {
                future.get(30, TimeUnit.SECONDS);
            }
        } finally {
            pool.shutdownNow();
        }
    }
}
