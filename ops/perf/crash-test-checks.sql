-- The checks of the crash test (docs/perf/crash-test.md), run by ops/perf/crash-test.sh once the services are stopped.
-- It expects the schemas order_db, dispatch_db and merchant_db (each service's tables) and four tables it loaded:
--   answered      the order ids k6 got a 201 for
--   records       every record on the five event topics, with its headers as Kafka's console consumer prints them
--   dead_letters  the number of records on the dead-letter topics
--   floors        the least that must have happened; the counts of 201 answers and events are filled in here
-- It fills `checks`. A count above 0 in any row but an `info` one is a failure.

CREATE TABLE events AS
SELECT topic,
       substring(headers FROM '__TypeId__:([A-Za-z]+)') AS type,
       (value ->> 'eventId')::uuid AS event_id,
       (value ->> 'orderId')::bigint AS order_id,
       (value ->> 'offerId')::bigint AS offer_id
FROM records;
ANALYZE events;

-- The status changes that publish an event, and the consumer group that must process each event it does not ignore.
CREATE TABLE published (status text, type text);
INSERT INTO published VALUES
    ('PLACED', 'OrderPlaced'), ('READY', 'OrderReady'), ('PICKED_UP', 'OrderPickedUp'),
    ('DELIVERED', 'OrderDelivered'), ('CANCELLED', 'OrderCancelled');
CREATE TABLE consumed (type text, consumer_group text);
INSERT INTO consumed VALUES
    ('OrderReady', 'dispatch-service'), ('OrderPickedUp', 'dispatch-service'), ('OrderDelivered', 'dispatch-service'),
    ('CourierAssigned', 'order-service'), ('CourierUnassigned', 'order-service');

CREATE VIEW processed AS
SELECT consumer_group, event_id FROM order_db.processed_events
UNION ALL
SELECT consumer_group, event_id FROM dispatch_db.processed_events;

-- What dispatch must say about an order, given its status in order-service.
CREATE TABLE same_status (order_status text, dispatch_status text);
INSERT INTO same_status VALUES
    ('READY', 'WAITING'), ('READY', 'ASSIGNED'), ('PICKED_UP', 'PICKED_UP'), ('DELIVERED', 'DONE');

CREATE TABLE checks (n int GENERATED ALWAYS AS IDENTITY, kind text, what text, count bigint);

INSERT INTO checks (kind, what, count) VALUES
('info', 'orders answered with 201', (SELECT count(*) FROM answered)),
('info', 'orders in order-service', (SELECT count(*) FROM order_db.orders)),
('info', 'events on order-events and courier-events', (
    SELECT count(*) FROM events WHERE topic IN ('order-events', 'courier-events')));
INSERT INTO checks (kind, what, count) SELECT 'info', '  ' || type, count(*) FROM events GROUP BY type ORDER BY type;

INSERT INTO checks (kind, what, count) VALUES
('lost', '201 answers with no order', (
    SELECT count(*) FROM answered a WHERE NOT EXISTS (SELECT FROM order_db.orders o WHERE o.id = a.order_id))),
('lost', 'events left in an outbox', (
    SELECT count(*) FROM (SELECT id FROM order_db.event_publication
        UNION ALL SELECT id FROM dispatch_db.event_publication
        UNION ALL SELECT id FROM merchant_db.event_publication) o)),
('lost', 'status changes with no event', (
    SELECT count(*) FROM order_db.order_events h JOIN published p ON p.status = h.to_status
    WHERE NOT EXISTS (SELECT FROM events e WHERE e.type = p.type AND e.order_id = h.order_id))),
('lost', 'order events with no status change', (
    SELECT count(*) FROM events e WHERE e.topic = 'order-events' AND NOT EXISTS (
        SELECT FROM order_db.order_events h JOIN published p ON p.status = h.to_status
        WHERE p.type = e.type AND h.order_id = e.order_id))),
('lost', 'accepted offers with no CourierAssigned', (
    SELECT count(*) FROM dispatch_db.offers o WHERE o.status = 'ACCEPTED'
    AND NOT EXISTS (SELECT FROM events e WHERE e.type = 'CourierAssigned' AND e.offer_id = o.id))),
('lost', 'events their consumer never processed', (
    SELECT count(*) FROM events e JOIN consumed c ON c.type = e.type WHERE NOT EXISTS (
        SELECT FROM processed p WHERE p.consumer_group = c.consumer_group AND p.event_id = e.event_id))),
('lost', 'records on dead-letter topics', (SELECT coalesce(sum(records), 0) FROM dead_letters)),
('lost', 'READY orders dispatch does not know', (
    SELECT count(DISTINCT h.order_id) FROM order_db.order_events h WHERE h.to_status = 'READY'
    AND NOT EXISTS (SELECT FROM dispatch_db.dispatch_orders d WHERE d.order_id = h.order_id))),
('lost', 'dispatch orders that were never READY', (
    SELECT count(*) FROM dispatch_db.dispatch_orders d WHERE NOT EXISTS (
        SELECT FROM order_db.order_events h WHERE h.to_status = 'READY' AND h.order_id = d.order_id))),
('lost', 'orders whose status or courier differs in dispatch', (
    SELECT count(*) FROM order_db.orders o JOIN dispatch_db.dispatch_orders d ON d.order_id = o.id
    WHERE o.courier_id IS DISTINCT FROM d.courier_id
    OR NOT EXISTS (SELECT FROM same_status s WHERE s.order_status = o.status AND s.dispatch_status = d.status))),
('applied twice', 'orders that entered a status twice', (
    SELECT count(*) FROM (
        SELECT FROM order_db.order_events GROUP BY order_id, to_status HAVING count(*) > 1) r)),
('applied twice', 'breaks in an order''s status history', (
    SELECT count(*) FROM (
        SELECT from_status, lag(to_status) OVER (PARTITION BY order_id ORDER BY id) AS previous
        FROM order_db.order_events) h
    WHERE from_status IS DISTINCT FROM previous)),
-- Courier events are told apart by offer, since an order can be assigned again after a courier goes OFFLINE.
('applied twice', 'changes published as two events', (
    SELECT count(*) FROM (
        SELECT FROM events WHERE topic IN ('order-events', 'courier-events')
        GROUP BY type, order_id, offer_id HAVING count(DISTINCT event_id) > 1) r)),
('applied twice', 'orders with two open offers', (
    SELECT count(*) FROM (
        SELECT FROM dispatch_db.offers WHERE status = 'OFFERED' GROUP BY order_id HAVING count(*) > 1) r)),
('applied twice', 'orders accepted twice', (
    SELECT count(*) FROM (
        SELECT order_id, count(*) AS accepted FROM dispatch_db.offers WHERE status = 'ACCEPTED' GROUP BY order_id) a
    WHERE accepted > 1 + (SELECT count(DISTINCT e.event_id) FROM events e
        WHERE e.type = 'CourierUnassigned' AND e.order_id = a.order_id))),
-- Freed twice, a courier is not BUSY while they hold an order; never freed, they are BUSY with none.
('applied twice', 'couriers BUSY without work, or not BUSY with it', (
    SELECT count(*) FROM dispatch_db.couriers c WHERE (c.status = 'BUSY') <> (
        EXISTS (SELECT FROM dispatch_db.dispatch_orders d
            WHERE d.courier_id = c.id AND d.status IN ('ASSIGNED', 'PICKED_UP'))
        OR EXISTS (SELECT FROM dispatch_db.offers o WHERE o.courier_id = c.id AND o.status = 'OFFERED')))),
-- Reported, not a failure: delivery is at least once. An event whose send was not yet recorded when its service was
-- killed is sent again, and the consumer skips the repeat. The `applied twice` rows are there for one it did not skip.
('info', 'events sent again (repeats on a topic)', (
    SELECT coalesce(sum(times - 1), 0) FROM (
        SELECT count(*) AS times FROM events GROUP BY topic, event_id) r));

UPDATE floors SET actual = (SELECT count(*) FROM answered) WHERE what = '201 answers';
UPDATE floors SET actual = (SELECT count(*) FROM events WHERE type = what) WHERE actual IS NULL;
