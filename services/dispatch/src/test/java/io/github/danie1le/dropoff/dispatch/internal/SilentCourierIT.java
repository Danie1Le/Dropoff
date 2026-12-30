package io.github.danie1le.dropoff.dispatch.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import io.github.danie1le.dropoff.DispatchTestcontainers;
import io.github.danie1le.dropoff.dispatch.DispatchFixtures;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * An order whose courier sends no location for 5 minutes before the pickup is taken back (ticket #236), against real
 * Postgres, Redis and Kafka. Nothing is rolled back: each test deletes its rows and takes its couriers out of the geo
 * set.
 */
@SpringBootTest
@Import({DispatchTestcontainers.class, SilentCourierIT.ClockFixture.class})
class SilentCourierIT {

    private static final Position AT_THE_SHOP = new Position(30.2680, -97.7431);

    /** A clock the test moves by hand. */
    static final class MutableClock extends Clock {
        private volatile Instant now = Instant.now();

        void reset() {
            now = Instant.now();
        }

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class ClockFixture {
        @Bean
        @Primary
        MutableClock testClock() {
            return new MutableClock();
        }
    }

    private final MutableClock clock;
    private final SilentCourierJob job;
    private final DispatchAgainJob dispatchAgainJob;
    private final DispatchService dispatch;
    private final DeliveryService delivery;
    private final OfferService offers;
    private final CourierService couriers;
    private final StringRedisTemplate redis;
    private final JdbcClient jdbc;
    private final TransactionTemplate transaction;
    private final List<Long> orderIds = new ArrayList<>();
    private final List<Long> courierIds = new ArrayList<>();

    SilentCourierIT(
            @Autowired MutableClock clock,
            @Autowired SilentCourierJob job,
            @Autowired DispatchAgainJob dispatchAgainJob,
            @Autowired DispatchService dispatch,
            @Autowired DeliveryService delivery,
            @Autowired OfferService offers,
            @Autowired CourierService couriers,
            @Autowired StringRedisTemplate redis,
            @Autowired JdbcClient jdbc,
            @Autowired TransactionTemplate transaction) {
        this.clock = clock;
        this.job = job;
        this.dispatchAgainJob = dispatchAgainJob;
        this.dispatch = dispatch;
        this.delivery = delivery;
        this.offers = offers;
        this.couriers = couriers;
        this.redis = redis;
        this.jdbc = jdbc;
        this.transaction = transaction;
    }

    @BeforeEach
    void resetClock() {
        clock.reset();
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

    private long availableCourier() {
        long id = couriers.create("Carla").id();
        courierIds.add(id);
        couriers.moveTo(id, AT_THE_SHOP);
        couriers.changeStatus(id, CourierStatus.AVAILABLE);
        return id;
    }

    private long waitingOrder() {
        long orderId = DispatchFixtures.waitingOrder(jdbc);
        orderIds.add(orderId);
        return orderId;
    }

    private record Assigned(long courierId, long orderId, long offerId) {}

    /** An order a courier has accepted and not picked up yet. */
    private Assigned assigned() {
        return assignedTo(availableCourier());
    }

    private Assigned assignedTo(long courierId) {
        long orderId = waitingOrder();
        assertThat(dispatch.dispatch(orderId)).isTrue();
        long offerId = jdbc.sql("SELECT id FROM offers WHERE order_id = ? AND courier_id = ?")
                .params(orderId, courierId)
                .query(Long.class)
                .single();
        offers.accept(courierId, offerId);
        return new Assigned(courierId, orderId, offerId);
    }

    private String orderStatus(long orderId) {
        return jdbc.sql("SELECT status FROM dispatch_orders WHERE order_id = ?")
                .param(orderId)
                .query(String.class)
                .single();
    }

    /** The order's courier in dispatch, or none. */
    private List<Long> courierOf(long orderId) {
        return jdbc.sql("SELECT courier_id FROM dispatch_orders WHERE order_id = ? AND courier_id IS NOT NULL")
                .param(orderId)
                .query(Long.class)
                .list();
    }

    private List<Long> openOfferCouriers(long orderId) {
        return jdbc.sql("SELECT courier_id FROM offers WHERE order_id = ? AND status = 'OFFERED'")
                .param(orderId)
                .query(Long.class)
                .list();
    }

    private CourierStatus courierStatus(long courierId) {
        return couriers.get(courierId).status();
    }

    private void assertKept(Assigned a) {
        assertThat(orderStatus(a.orderId())).isEqualTo("ASSIGNED");
        assertThat(courierOf(a.orderId())).containsExactly(a.courierId());
        assertThat(courierStatus(a.courierId())).isEqualTo(CourierStatus.BUSY);
    }

    @Test
    void anOrderIsWaitingAgainOnceItsCourierIsSilentForFiveMinutes() {
        Assigned a = assigned();
        clock.advance(Duration.ofMinutes(5).minusSeconds(1));
        job.run();
        assertKept(a);

        clock.advance(Duration.ofSeconds(1));
        job.run();

        assertThat(orderStatus(a.orderId())).isEqualTo("WAITING");
        assertThat(courierOf(a.orderId())).isEmpty();
        assertThat(courierStatus(a.courierId())).isEqualTo(CourierStatus.OFFLINE);
        // order-service clears the customer's courier from this event (its CourierAssignmentWriterIT).
        assertThat(DispatchFixtures.awaitCourierEvent("CourierUnassigned", a.orderId(), a.courierId()))
                .contains("\"offerId\":" + a.offerId() + ",");
    }

    @Test
    void theOrderGoesToAnotherCourierAndNotBackToTheSilentOne() {
        Assigned a = assigned();
        clock.advance(Duration.ofMinutes(6));

        job.run();
        dispatchAgainJob.run();
        assertThat(openOfferCouriers(a.orderId())).as("nobody else is free").isEmpty();

        // Going AVAILABLE is what offers them the order that waits.
        long next = availableCourier();
        assertThat(openOfferCouriers(a.orderId())).containsExactly(next);
    }

    @Test
    void theOrderIsDispatchedAgainInTheSameRun() {
        Assigned a = assigned();
        long next = availableCourier();
        clock.advance(Duration.ofMinutes(6));

        job.run();

        assertThat(openOfferCouriers(a.orderId())).containsExactly(next);
    }

    @Test
    void aCourierWhoKeepsSendingLocationsKeepsTheOrder() {
        Assigned a = assigned();
        for (int i = 0; i < 3; i++) {
            clock.advance(Duration.ofMinutes(4));
            // Standing still at the shop is still a sign of life.
            couriers.moveTo(a.courierId(), AT_THE_SHOP);
            job.run();
        }

        assertKept(a);
    }

    @Test
    void aCourierWhoStoodStillBeforeAcceptingIsNotSilentAtOnce() {
        long courierId = availableCourier();
        clock.advance(Duration.ofMinutes(30));
        Assigned a = assignedTo(courierId);

        job.run();

        assertKept(a);
    }

    @Test
    void aPickedUpOrderIsNeverTakenBack() {
        Assigned a = assigned();
        delivery.pickedUp(a.orderId(), a.courierId());
        clock.advance(Duration.ofHours(3));

        job.run();

        assertThat(orderStatus(a.orderId())).isEqualTo("PICKED_UP");
        assertThat(courierOf(a.orderId())).containsExactly(a.courierId());
        assertThat(courierStatus(a.courierId())).isEqualTo(CourierStatus.BUSY);
    }

    /** A late pickup can leave a courier with two orders (ticket #85). */
    @Test
    void aSilentCourierWhoCarriesAnOrderLosesOnlyTheOneNotPickedUp() {
        Assigned carried = assigned();
        delivery.pickedUp(carried.orderId(), carried.courierId());
        long second = waitingOrder();
        jdbc.sql("INSERT INTO offers (order_id, courier_id, status, offered_at, expires_at, responded_at)"
                        + " VALUES (?, ?, 'ACCEPTED', now(), now() + interval '30 seconds', now())")
                .params(second, carried.courierId())
                .update();
        jdbc.sql("UPDATE dispatch_orders SET status = 'ASSIGNED', courier_id = ? WHERE order_id = ?")
                .params(carried.courierId(), second)
                .update();
        clock.advance(Duration.ofMinutes(6));

        job.run();

        assertThat(orderStatus(second)).isEqualTo("WAITING");
        assertThat(orderStatus(carried.orderId())).isEqualTo("PICKED_UP");
        assertThat(courierStatus(carried.courierId())).isEqualTo(CourierStatus.BUSY);
    }

    @Test
    void aPickupInFlightIsWaitedForAndKeepsTheOrder() throws Exception {
        Assigned a = assigned();
        clock.advance(Duration.ofMinutes(6));

        runWhileUncommitted(
                () -> jdbc.sql("UPDATE dispatch_orders SET status = 'PICKED_UP' WHERE order_id = ?")
                        .param(a.orderId())
                        .update(),
                "dispatch_orders");

        assertThat(orderStatus(a.orderId())).isEqualTo("PICKED_UP");
        assertThat(courierStatus(a.courierId())).isEqualTo(CourierStatus.BUSY);
    }

    @Test
    void aLocationInFlightIsWaitedForAndKeepsTheOrder() throws Exception {
        Assigned a = assigned();
        clock.advance(Duration.ofMinutes(6));

        runWhileUncommitted(() -> couriers.moveTo(a.courierId(), AT_THE_SHOP), "couriers");

        assertKept(a);
    }

    /** Runs the job while {@code change} is not committed yet, and commits it once the job waits for its row lock. */
    private void runWhileUncommitted(Runnable change, String lockedTable) throws Exception {
        CountDownLatch changed = new CountDownLatch(1);
        CountDownLatch commit = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<?> holder = executor.submit(() -> transaction.executeWithoutResult(status -> {
                change.run();
                // Hibernate writes a changed courier only at commit; the row lock is already held.
                changed.countDown();
                try {
                    commit.await(20, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }));
            assertThat(changed.await(5, TimeUnit.SECONDS)).isTrue();
            Future<?> run = executor.submit(job::run);
            await().atMost(Duration.ofSeconds(10)).until(() -> someoneWaitsOn(lockedTable));

            commit.countDown();
            holder.get(10, TimeUnit.SECONDS);
            run.get(10, TimeUnit.SECONDS);
        } finally {
            commit.countDown();
            executor.shutdownNow();
        }
    }

    private boolean someoneWaitsOn(String table) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock'"
                        + " AND query LIKE '%' || ? || '%' AND pid <> pg_backend_pid())")
                .param(table)
                .query(Boolean.class)
                .single();
    }

    @RepeatedTest(3)
    void aCourierGoingOfflineAtThatMomentIsUnassignedOnce() throws Exception {
        Assigned a = assigned();
        long next = availableCourier();
        clock.advance(Duration.ofMinutes(6));
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            List<Future<?>> both = List.of(
                    executor.submit(() -> {
                        start.await();
                        job.run();
                        return null;
                    }),
                    executor.submit(() -> {
                        start.await();
                        couriers.changeStatus(a.courierId(), CourierStatus.OFFLINE);
                        return null;
                    }));
            start.countDown();
            for (Future<?> one : both) {
                one.get(20, TimeUnit.SECONDS);
            }
        } finally {
            executor.shutdownNow();
        }

        assertThat(courierStatus(a.courierId())).isEqualTo(CourierStatus.OFFLINE);
        assertThat(openOfferCouriers(a.orderId())).containsExactly(next);
        DispatchFixtures.awaitCourierEvent("CourierUnassigned", a.orderId(), a.courierId());
        assertThat(DispatchFixtures.courierEvents("CourierUnassigned", a.orderId()))
                .hasSize(1);
    }

    /** order-service can know of the pickup before dispatch does; the order then returns to the courier who has it. */
    @Test
    void aPickupHeardOfAfterTheTakeBackReturnsTheOrder() {
        Assigned a = assigned();
        long next = availableCourier();
        clock.advance(Duration.ofMinutes(6));
        job.run();

        delivery.pickedUp(a.orderId(), a.courierId());

        assertThat(orderStatus(a.orderId())).isEqualTo("PICKED_UP");
        assertThat(courierOf(a.orderId())).containsExactly(a.courierId());
        assertThat(courierStatus(a.courierId())).isEqualTo(CourierStatus.BUSY);
        assertThat(courierStatus(next)).isEqualTo(CourierStatus.AVAILABLE);
    }

    /** No location can be saved while the database is down, so afterwards every courier looks silent. */
    @Test
    void afterADatabaseOutageACourierWhoSendsALocationInTimeKeepsTheOrder(@Autowired CourierAssignments assignments) {
        CourierAssignments failingOnce = mock(CourierAssignments.class);
        when(failingOnce.silentCouriers(any(), anyInt()))
                .thenThrow(new DataAccessResourceFailureException("Postgres is down"))
                .thenAnswer(call -> assignments.silentCouriers(call.getArgument(0), call.getArgument(1)));
        SilentCourierJob throughTheOutage = new SilentCourierJob(failingOnce, couriers, clock);
        Assigned back = assigned();
        Assigned gone = assigned();
        clock.advance(Duration.ofMinutes(6));
        throughTheOutage.run();

        throughTheOutage.run();
        assertKept(back);
        assertKept(gone);

        clock.advance(Duration.ofMinutes(4));
        couriers.moveTo(back.courierId(), AT_THE_SHOP);
        clock.advance(Duration.ofMinutes(1));
        throughTheOutage.run();

        assertKept(back);
        assertThat(orderStatus(gone.orderId())).isEqualTo("WAITING");
        assertThat(courierStatus(gone.courierId())).isEqualTo(CourierStatus.OFFLINE);
    }

    @Test
    void aCourierWhoseTakeBackFailsDoesNotStopTheOthers() {
        Assigned broken = assigned();
        clock.advance(Duration.ofSeconds(1));
        Assigned a = assigned();
        // An ASSIGNED order always has an accepted offer; without one the take-back throws.
        jdbc.sql("DELETE FROM offers WHERE id = ?").param(broken.offerId()).update();
        clock.advance(Duration.ofMinutes(6));

        job.run();

        assertKept(broken);
        assertThat(orderStatus(a.orderId())).isEqualTo("WAITING");
    }
}
