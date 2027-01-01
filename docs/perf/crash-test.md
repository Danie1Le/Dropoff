# Crash test: events under forced restarts

The order flow depends on events that must not be lost or applied twice. Each service writes its events to the outbox
in the same transaction as the change, a relay publishes them to Kafka keyed by order id, and consumers skip events
they have already processed (ADR-0006, `docs/milestones/M5.md`). This test killed services and the Kafka broker while
orders were being placed, then counted what was published against what was consumed.

## Result

Across 20 forced crashes, 11,029 Kafka events were published and **0 were lost or applied twice**.

| What | Count |
|---|---|
| Orders placed | 5,290 |
| Kafka events | 11,029: 5,290 `OrderPlaced`, 5,286 `OrderReady`, 152 `OrderPickedUp`, 136 `OrderDelivered`, 165 `CourierAssigned` |
| Forced crashes | 20: 6 order-service, 6 dispatch-service, 6 merchant-service, 2 Kafka broker |
| Lost events | 0 |
| Duplicated events | 0 |
| Redeliveries skipped by a consumer | 1, the first event dispatch-service processed after one of its restarts |

## Setup

| | |
|---|---|
| Commit | `4b6378d` |
| Date | 2026-11-13 |
| Host | the machine in the [performance write-up](README.md#setup) |
| Stack | the `demo` profile, run as its own Compose project; nothing else running |
| Load | k6 on the host, constant arrival rate of 10 `POST /orders` a second for 10 minutes (6,000 requests); the simulator's customer bots added 75 orders |
| Couriers | the simulator's 30 couriers, driving at 200 km/h instead of 30 so more orders finish |
| Crashes | one `docker kill -s KILL` every 25 s, rotating through order, dispatch, merchant and Kafka, each followed by `docker start` 3 s later |

## Method

1. Run the load and the crash loop together. All containers came back healthy after every kill, and none were
   OOM-killed.
2. Drain: stop the simulator, then wait until the outbox is empty in all three databases, every consumer group's lag
   is 0, and the order status counts hold for 30 s.
3. Count with SQL against the three databases and with dumps of every topic:
   - **Lost:** `201` responses with no matching order row; rows left in `event_publication` (the outbox deletes rows
     once published, so any row left is unpublished); status changes in `order_events` with no record on
     `order-events`, and the reverse; accepted offers with no `CourierAssigned`; events on a topic with no
     `processed_events` row in the consuming group (0 of 5,739); records on the four dead-letter topics; READY orders
     unknown to dispatch, and dispatch rows with no READY order; status and courier mismatches between order-service
     and dispatch-service.
   - **Duplicated:** an order entering the same status twice; breaks in an order's status history; two event ids for
     the same event type and order, or for the same offer; the same event id on a topic more than once; an order with
     two accepted or two open offers; couriers freed twice (the 29 busy couriers held exactly 29 active orders).

Every lost and duplicated check was 0.

## What else the run showed

- **API errors follow the order-service downtime.** 5,214 of 6,000 requests got a `201`. All 786 failures were
  connection errors, with no 4xx or 5xx, and order-service was down for 77.0 s across its 6 kills, which predicts
  about 770 failed requests at 10 a second. Kills of dispatch, merchant and Kafka caused no failed requests. One order
  was saved while its client saw an error.
- **Few orders finished, because of courier capacity.** 5,286 of 5,290 orders reached READY and were handed to
  dispatch, but 30 couriers could deliver only 136 in the time. At the end, 5,121 orders were waiting for a courier.
- **Recovery after a kill:**

  | Service | Started, median / max | Healthy, median / max | First event processed, median / max |
  |---|---|---|---|
  | order | 12.8 / 13.2 s | 16.0 / 16.1 s | 12.8 / 13.3 s (first status write) |
  | dispatch | 13.8 / 14.0 s | 20.6 / 20.8 s | 44.7 / 92.4 s |
  | merchant | 12.4 / 14.2 s | 16.1 / 21.0 s | no events during the run |
  | Kafka | 16.7 / 16.8 s | 27.7 / 27.8 s | 62.5 / 62.7 s (dispatch's consumer) |

  "Healthy" times are upper bounds, since the health check runs every 10 s. The dispatch delay fits the consumer group
  waiting out the killed member's session timeout before it rebalances (45 s by default); this was not confirmed from
  the broker logs. Events wait in Kafka during that window.

## Limits

- One run, with one broker. Postgres was never killed.
- The path where the outbox re-sends events after a restart was not shown to run: the logs had no republish lines and
  no record was sent twice, so no kill seems to have landed between a commit and its publish. That path relies on Spring Modulith's `republish-outstanding-events-on-restart`, which all three services turn
  on.
- Only 165 courier events flowed, and the merchant kills exercised no events.
- "Applied once" means at-least-once delivery plus duplicate skipping, not Kafka transactions.
- The load and crash scripts used for this run are not in the repo; the setup and method above describe them. The script
  below was written from that description afterwards.

## Run it again

With Docker running, from the repo root (Git Bash on Windows):

```bash
ops/perf/crash-test.sh                 # 10 minutes of load, then the drain and the counts
ops/perf/crash-test.sh --duration 5m   # a shorter trial, with 10 kills, 1 of them of Kafka
ops/perf/crash-test.sh --dry-run       # what it would do, and the least that must happen; needs no Docker
```

It builds the images (`--no-build` skips that), starts the stack in its own Compose project, `dropoff-crash-test`, with
empty volumes, and removes it at the end, also after a failure or Ctrl+C. It prints one row per check in
[Method](#method) and exits non-zero if any `lost` or `applied twice` row is above 0, if the events never finish
draining, or if a topic could not be read in full. The checks themselves are in `ops/perf/crash-test-checks.sql`.

It also fails when too little happened for the checks to mean anything. A second table sets the least each of these must
reach beside what it reached: `201` answers, READY orders, courier assignments, pickups and deliveries (all scaled to the
length of the run), the planned kills, a restart after each, and the simulator still running when the drain starts. The
floors for courier events are a quarter of what the run above reached, and may need adjusting after the first full run.

It kills in rounds of ten: order, dispatch, merchant, three times over, then Kafka. In 10 minutes that makes the 20 kills
of the run above, 6 of each service and 2 of Kafka. Only those counts were recorded, not the order of the kills, so the
order here is a choice. A run under about 4 minutes has no time for a whole round: it never kills Kafka, and says so.

**It has not had a full run yet.** The numbers on this page all come from the run of 2026-11-13. The script differs from
that run in three ways:

- k6 runs in its container on the Compose network, not on the host.
- An order may be accepted a second time after its first courier was unassigned.
- Orders left PLACED are cancelled after a day instead of 10 minutes, so that the drain can end.

The run above counted the same event id on a topic more than once as a duplicate, and found none. The script only reports
that number: the outbox may send an event again after a crash, and the consumer then skips the repeat. An event that is
applied twice is still a failure.
