# Dropoff build plan (M0–M11)

**Where the project is:** M0 to M10 are done. In M11 everything specified is merged; what is left is under [Still open](#still-open).

This is the build order for Dropoff. Every decision it relies on is settled in a closed ticket on the [wayfinder map](https://github.com/Danie1Le/Dropoff/issues/2) or in an ADR under `docs/adr/`. Domain words follow `GLOSSARY.md`. When this plan and a ticket disagree, the ticket wins; fix the plan in the same PR.

## How every PR works

1. Branch from `main` (`feat/…`, `chore/…`, `docs/…`). Use Conventional Commits.
2. Write domain rules test-first (the order status rules, dispatch candidate selection). Plumbing gets tests after.
3. Review the PR against the coding standards and the spec. Every review comment gets a reply (fixed with the commit, or kept with the reason) and is resolved before merge.
4. CI is green: Spotless, Error Prone + NullAway, unit tests (`*Test`), integration tests (`*IT`, Testcontainers).
5. In `docs/roadmap.html`, set `done: true` on finished tasks and bump the "Data last synced" date.
6. The PR is reviewed and merged.

Each PR lists its **scope**, **tests** and **decisions** (`#n` = ticket on the map, `ADR-n` = `docs/adr/`).

## Decision index

| Area | Decided in |
|---|---|
| Foundations (monolith first, JPA + Flyway, BIGINT ids, cents, order status rules, Redis geo, events, STOMP) | #3, ADR-0001–0004 |
| Versions (Spring Boot 4.1.2, Modulith 2.1.2, springdoc 3.2.0, Gradle 9.8.2) | #5 |
| Docker images | #6 |
| Coding standards | #7 |
| API conventions | #8 (amended by #42) |
| Endpoints, delivery address snapshot | #9 |
| Order command endpoints | #10, ADR-0005 |
| Offer lifecycle | #11 |
| Courier location | #12 |
| Stuck orders | #13 |
| Background jobs (`SKIP LOCKED`) | #14 |
| Outbox | #15, ADR-0006 |
| Service split | #16 (amended twice), ADR-0007 |
| Gradle layout, shared event contracts | #31, ADR-0008 |
| Kafka topics | #32 |
| Demo data and simulator | #33 |
| Metrics and Grafana | #34 |
| M7 method | #35 |
| Images | #36 |
| README | #37 |
| Gate findings: payloads, error codes, shapes, courier rules, outbox settings, M5 order | #42 |
| Web frontend (stack, same-origin proxy, live tracking, tests, CI) | #153 (amended by #163), ADR-0009 |
| Web redesign | #199 |
| Oldest order first, live tracking you can trust, order again, repeatable measurements | #234 |

## Shared contracts

These apply across many PRs, and #42 is the source for all of them.

**Events.** Every event is a Java record with `eventId` (UUID) and `occurredAt`, plus the fields below. From M3-3 the records live in the top-level `io.github.danie1le.dropoff.contracts` package, so a publisher and its listeners never depend on each other (ADR-0008). That package holds records and enums only, with no Spring and no dependency on another module, and takes additive changes only:

| Event | Fields | Published by | From |
|---|---|---|---|
| `OrderPlaced` | orderId, customerId, merchantId, totalCents | order | M2-3 |
| `OrderCancelled` | orderId, merchantId, actor | order | M2-5 |
| `OrderReady` | orderId, merchantId, merchantName, merchantAddress, pickupLat, pickupLng, deliveryAddress, deliveryLat, deliveryLng, readyAt | order | M2-5 |
| `CourierAssigned` | orderId, courierId, offerId | dispatch | M3-3 |
| `CourierUnassigned` | orderId, courierId, offerId | dispatch | M3-4 |
| `OrderPickedUp` | orderId, courierId | order | M3-5 |
| `OrderDelivered` | orderId, courierId | order | M3-5 |
| `CourierLocationUpdated` | courierId, orderId, lat, lng, at | dispatch | M4-2 |
| `MerchantChanged` | merchantId, name, address, open, lat, lng, version | merchant | M5-3 |
| `MenuItemChanged` | menuItemId, merchantId, name, priceCents, available, version | merchant | M5-3 |

**Error codes** (Problem Details `code` field):
- 400: `VALIDATION_FAILED`, `MALFORMED_REQUEST`, `IDEMPOTENCY_KEY_REQUIRED`.
- 404 (resource in the URL path): `MERCHANT_NOT_FOUND`, `MENU_ITEM_NOT_FOUND`, `CUSTOMER_NOT_FOUND`, `ORDER_NOT_FOUND`, `COURIER_NOT_FOUND`, `OFFER_NOT_FOUND`.
- 409: `INVALID_STATUS_TRANSITION`, `OFFER_CLOSED`, `COURIER_NOT_BUSY`, `COURIER_BUSY`, `COURIER_LOCATION_UNKNOWN`, `COURIER_HAS_ACTIVE_DELIVERY`.
- 422 (an id or rule in the body): `CUSTOMER_UNKNOWN`, `MERCHANT_UNKNOWN`, `MENU_ITEM_UNKNOWN`, `MENU_ITEM_UNAVAILABLE`, `MENU_ITEM_WRONG_MERCHANT`, `MERCHANT_CLOSED`, `ORDER_TOTAL_TOO_LARGE`, `IDEMPOTENCY_KEY_REUSED`.
- 500: `INTERNAL_ERROR`.
- Errors raised by Spring itself (unknown route, wrong method, unsupported media type …) use the HTTP status name as their code, e.g. `NOT_FOUND`, `METHOD_NOT_ALLOWED`.

**Order body** (from `GET /api/v1/orders/{id}` and every order command): `{id, customerId, merchantId, courierId|null, status, totalCents, deliveryAddress: {address, lat, lng}, lines: [{menuItemId, quantity, priceCents}], createdAt, updatedAt}`.

**Merchant body** (from `POST /api/v1/merchants`, `GET` and `PATCH /api/v1/merchants/{id}`, and each item of the list): `{id, name, address, lat, lng, open}`.

**Customer body** (from `POST /api/v1/customers`, `GET` and `PATCH /api/v1/customers/{id}`): `{id, name, address, lat, lng}`.

Location shape: a merchant's or customer's own location is flat (`address, lat, lng`), as in their request bodies. Only an order's delivery address, a copy taken at placement, is nested, as `deliveryAddress: {address, lat, lng}`. Events keep their own flat fields (see the table above).

PATCH bodies: an absent or null field means unchanged. To change a location, send address, lat and lng together. Text fields (names, addresses) are trimmed before they are stored: leading and trailing characters up to U+0020 (spaces, tabs, line breaks and other control characters) are removed, and a value that is empty after trimming is rejected as blank.

**STOMP messages** on `/topic/orders/{id}`:
- `{type: "STATUS", orderId, status, actor, at}`
- `{type: "LOCATION", orderId, courierId, lat, lng, at}`

**Offer body** (accept / decline, including a repeat): 200 `{offerId, orderId, status, respondedAt}`.

**Redis writes** (`GEOADD` / `ZREM`) run in an after-commit hook, so a rolled-back transaction never changes Redis.

**Event listeners update with conditions**, so out-of-order events can't corrupt state:
- `CourierAssigned` sets `orders.courier_id` and `orders.assigned_offer_id` only `WHERE status = 'READY' AND (assigned_offer_id IS NULL OR assigned_offer_id < :offerId)`: an offer-id high-water mark (#85).
- `CourierUnassigned` clears `courier_id` and records its offer in `assigned_offer_id` only `WHERE status = 'READY' AND (assigned_offer_id IS NULL OR assigned_offer_id <= :offerId)`, even when its `CourierAssigned` has not arrived yet (#237), so a stale `CourierAssigned` can never bring the courier back.
- Dispatch's `OrderPickedUp` / `OrderDelivered` update `dispatch_orders` only `WHERE courier_id = :courierId`.
- A guard matching 0 rows is logged and skipped.

**Outbox settings** (from M2):
- JDBC event publication registry (`spring-modulith-starter-jdbc`).
- `spring.modulith.events.completion-mode=delete`.
- `spring.modulith.events.republish-outstanding-events-on-restart=true`.
- While a service runs, failed sends at least 3 min old go out again every 15 s (ADR-0006, #237).
- Schema initialization off. The `event_publication` table comes from a Flyway migration copied from the Modulith 2.1.2 PostgreSQL schema.

---

## M0 — Project setup

Goal: an empty app that builds, tests and runs locally against Postgres and Redis in Docker, with CI on every push.

**M0-1 Gradle multi-project skeleton.**
- Scope:
  - Gradle 9.8.2 wrapper with the Kotlin DSL.
  - `settings.gradle.kts` with the foojay resolver.
  - `build-logic/` convention plugin `dropoff.java-conventions`: Java 21 toolchain, Spotless (palantir), Error Prone + NullAway (standard mode, `OnlyNullMarked=true`), JaCoCo report, and separate `test` (`*Test`) and `integrationTest` (`*IT`) tasks.
  - `gradle/libs.versions.toml`.
  - An empty `app/` subproject.
- Tests: the build passes on the empty project.
- Decisions: #5, #7, #31.

**M0-2 Spring Boot app and modules.**
- Scope:
  - Spring Boot 4.1.2 in `app/` (webmvc, validation, actuator). `data-jpa` arrives in M0-3 with the database, so the context loads without one here.
  - Root package `io.github.danie1le.dropoff`, with packages `merchant`, `order`, `dispatch` and `common`, each `@NullMarked`.
  - Spring Modulith 2.1.2.
- Tests: `ApplicationModules.verify()`; context loads.
- Decisions: #7, #31, ADR-0001.

**M0-3 Local infrastructure and database baseline.**
- Scope:
  - `compose.yaml` with `postgres:18.6-alpine` and `redis:8.10.3-alpine`.
  - `spring-boot-starter-data-jpa` and `spring-boot-starter-flyway`; Flyway `V1__baseline.sql`.
  - `ddl-auto=validate`.
  - The app runs with `./gradlew :app:bootRun`.
- Tests: a Testcontainers 2 smoke IT (Flyway runs, context starts).
- Decisions: #6, ADR-0002.

**M0-4 CI and standards.**
- Scope:
  - A GitHub Actions workflow on every push and PR (Temurin 21; `spotlessCheck`, `build`, `integrationTest`).
  - The `main` ruleset requires it.
  - `CODING_STANDARDS.md`, written from #7.
- Tests: CI green on the PR itself.
- Decisions: #4, #7.

## M1 — Merchants & menus

Goal: merchants can list what they sell.

**M1-1 Error handling and paging (`common`).**
- Scope:
  - `DomainException` with `code` and a category (`BAD_REQUEST` / `NOT_FOUND` / `CONFLICT` / `UNPROCESSABLE`).
  - One `@RestControllerAdvice` producing Problem Details with `code`.
  - `VALIDATION_FAILED` with `errors[{field,message}]` for body and parameters.
  - `MALFORMED_REQUEST`.
  - A path-variable or parameter type mismatch returns 400 `VALIDATION_FAILED`, naming the parameter.
  - `INTERNAL_ERROR` with no internals leaked.
  - The `/api/v1` prefix, configured once.
  - Paging: default 20, max 100, above returns 400; `PagedModel` responses.
- Tests: web-slice tests for each error shape and the paging limits.
- Decisions: #8, #42.

**M1-2 Merchants.**
- Scope:
  - Migration `merchants` (`id BIGINT identity`, name, address, lat, lng, `is_open` default true).
  - `POST /api/v1/merchants`, `GET /api/v1/merchants/{id}`, `GET /api/v1/merchants?page=`.
  - `PATCH /api/v1/merchants/{id}` (open, name; address + lat + lng only together).
  - Record DTOs; 201 + `Location`.
- Tests: web-slice tests and repository ITs, including a partial address returning 400.
- Decisions: #8, #9, #42.

**M1-3 Menu items and menu.**
- Scope:
  - Migration `menu_items` (`merchant_id` FK indexed, name not blank after trim, `price_cents BIGINT CHECK >= 0`, `is_available` default true).
  - `POST /api/v1/merchants/{id}/menu-items`, `GET /api/v1/menu-items/{id}`, `PATCH /api/v1/menu-items/{id}` (available, name, priceCents).
  - Menu item body: `{id, merchantId, name, priceCents, available}`; name trimmed.
  - `GET /api/v1/merchants/{id}/menu` returns all items with an `available` flag, as a JSON array ordered by id, not paged.
  - A decimal `priceCents` (e.g. `9.99`) returns 400 `VALIDATION_FAILED` on that field, and so does a price above 100000000 ($1,000,000); 0 is allowed.
  - A closed merchant can still add and edit items; its menu stays readable.
  - No DELETE.
- Tests: `MenuItemApiIT` (full app, MockMvc, Testcontainers Postgres, including the price CHECK via plain SQL) and `MenuItemRequestsTest` (request records with a Bean Validation validator).
- Decisions: #3, #9.

**M1-4 Swagger UI.**
- Scope: springdoc 3.2.0, `/api/v1` group, error responses documented.
- Tests: an IT that `/v3/api-docs` lists the endpoints.
- Decisions: #5.

## M2 — Orders

Goal: customers place orders that move through a safe lifecycle.

Build order, issues (#50–#56) and implementation notes: `docs/milestones/M2.md`.

**M2-1 Customers.**
- Scope:
  - Migration `customers` (order module).
  - `POST/GET/PATCH /api/v1/customers`.
  - lat −90..90, lng −180..180; address + lat + lng change together; no geocoder.
- Tests: `CustomerApiIT` (full app, MockMvc, Testcontainers Postgres) and `CustomerRequestsTest` (plain unit tests of the address/lat/lng-together rule; field validation is covered in `CustomerApiIT`).
- Decisions: #9, #42.

**M2-2 Order schema and order status rules (TDD).**
- Scope:
  - Migrations:
    - `orders`: status CHECK, `total_cents`, `delivery_address` / `delivery_lat` / `delivery_lng`, `idempotency_key UNIQUE`, `request_hash`, `courier_id` nullable, `created_at` / `updated_at` TIMESTAMPTZ.
    - `order_lines`: price snapshot.
    - `order_events`: from/to status, `actor` CHECK, `created_at`.
    - `event_publication`: the Modulith 2.1.2 schema.
  - Cross-module FKs per ADR-0003.
  - Outbox settings from "Shared contracts".
  - Pure-Java order status rules: transitions, which actor may take each step, and repeated-command no-op.
- Tests: unit tests written first, covering every legal and illegal step, the actor rules and the no-op.
- Decisions: #3, #9, #10, #15, #42, ADR-0003, ADR-0004, ADR-0006.

**M2-3 Place order.**
- Scope:
  - `POST /api/v1/orders` (customerId, merchantId, lines of menuItemId + quantity): 1 to 100 lines, quantity 1 to 999; outside these limits returns 400 `VALIDATION_FAILED`.
  - The server computes the total and copies price snapshots and the customer's address.
  - 422 errors: `CUSTOMER_UNKNOWN`, `MERCHANT_UNKNOWN`, `MENU_ITEM_UNKNOWN`, `MENU_ITEM_UNAVAILABLE`, `MENU_ITEM_WRONG_MERCHANT`, `MERCHANT_CLOSED`.
  - Publishes `OrderPlaced`.
- Tests: an IT for each rule; total and snapshot tests; event published (Modulith `Scenario`).
- Decisions: #3, #8, #9, #42.

**M2-4 Idempotency key.**
- Scope:
  - The `Idempotency-Key` header is required (missing or blank returns 400 `IDEMPOTENCY_KEY_REQUIRED`, checked before the body). A key longer than 255 characters returns 400 `VALIDATION_FAILED` on `Idempotency-Key`.
  - `request_hash` = SHA-256 of the canonical request (lines sorted by menuItemId).
  - Same key + same hash replays 201 with `Idempotent-Replayed: true`. Same key + different hash returns 422 `IDEMPOTENCY_KEY_REUSED`.
  - A concurrent duplicate waits on the unique index, then replays, gets 422, or proceeds if the first rolled back.
- Tests: ITs for replay, a changed body, a missing header, and two concurrent requests.
- Decisions: #3, #8, #42.

**M2-5 Order commands and events.**
- Scope:
  - `GET /api/v1/orders/{id}` (order body from "Shared contracts").
  - Merchant `accept` / `start-preparing` / `ready` / `cancel` and customer `cancel`: path-scoped POSTs with no body, returning 200 + the order.
  - A wrong caller gets 404 (`ORDER_NOT_FOUND`), an illegal step 409 `INVALID_STATUS_TRANSITION`, a repeat 200 no-op.
  - A conditional `UPDATE … WHERE status IN (…)`; an `order_events` row with its actor.
  - Publishes `OrderCancelled` and `OrderReady` (all fields).
- Tests: ITs for each command and for two racing cancels; events published (Modulith `Scenario`).
- Decisions: #10, #13, #15, #42, ADR-0005.

**M2-6 Order lists.**
- Scope:
  - `GET /api/v1/merchants/{id}/orders?status=&page=`: oldest first.
  - `GET /api/v1/customers/{id}/orders?page=`: newest first.
  - Hand-written SQL.
- Tests: repository ITs for sort order, filter and paging.
- Decisions: #9, ADR-0002.

**M2-7 Auto-cancel job.**
- Scope:
  - Every 30 s, orders PLACED for longer than `dropoff.orders.auto-cancel-after` (10 min) become CANCELLED with actor `SYSTEM`, and `OrderCancelled` is published.
  - `FOR UPDATE SKIP LOCKED`, one row per transaction, at most 50 per run.
- Tests: an IT with a clock fixture; an IT where two concurrent runs never cancel twice.
- Decisions: #13, #14.

## M3 — Dispatch

Goal: ready orders get the nearest available courier, with reassignment. The dispatch module never reads `orders`; it keeps its own `dispatch_orders`.

Build order, issues (#82–#87) and implementation notes: `docs/milestones/M3.md`.

**M3-1 Couriers and location.**
- Scope:
  - Migration `couriers`, plus the `orders.courier_id → couriers` FK (ADR-0003).
  - `POST /api/v1/couriers {name}` creates the courier OFFLINE with no location. `GET /api/v1/couriers/{id}`.
  - `PATCH /api/v1/couriers/{id}/status {status: AVAILABLE|OFFLINE}`. BUSY returns 400; no location gives 409 `COURIER_LOCATION_UNKNOWN`; AVAILABLE while BUSY gives 409 `COURIER_BUSY`, except that a courier with an open offer gets 200 and stays BUSY (#235).
  - A courier who becomes free (AVAILABLE, a decline or a delivery) is first offered the oldest waiting order in range and is then BUSY. Only without one do they become AVAILABLE and enter the geo set (#235).
  - `PUT /api/v1/couriers/{id}/location` is allowed in any status and writes Postgres every time. A new courier's path is: create, send a location, then AVAILABLE.
  - Redis geo key `couriers:available`: `GEOADD` when becoming AVAILABLE with no waiting order in range, and on each update while AVAILABLE; `ZREM` on OFFLINE. Writes happen after commit.
- Tests: ITs with Postgres + Redis containers for each rule.
- Decisions: #3, #12, #42.

**M3-2 Dispatch on READY.**
- Scope:
  - Migrations:
    - `dispatch_orders`: order_id PK, merchant name and address, pickup lat/lng, delivery address and lat/lng, `ready_at`, `courier_id`, status `WAITING` / `ASSIGNED` / `PICKED_UP` / `DONE`.
    - `offers`: status, `offered_at`, `expires_at`, `responded_at`.
    - Partial unique index `one_open_offer_per_order`.
  - The `OrderReady` listener inserts a `WAITING` row and dispatches.
  - Dispatching means:
    - `GEOSEARCH` 5 km nearest first, excluding couriers with an offer for this order in the last 5 min.
    - Claim the courier with `UPDATE couriers … WHERE status='AVAILABLE'` and `ZREM` it.
    - Insert an OFFERED offer expiring in 30 s.
  - A dispatch-again job every 10 s takes the `WAITING` rows with no OFFERED offer that a free courier can serve (`SKIP LOCKED`).
- Tests:
  - TDD unit tests for candidate selection and exclusion.
  - ITs for two orders racing for one courier, the listener-vs-job race (unique index) and dispatching again.
- Decisions: #3, #11, #13, #14, #42.

**M3-3 Offer endpoints and accepting.**
- Scope:
  - `GET /api/v1/couriers/{id}/offers/current`: 200 `{offerId, orderId, merchantName, merchantAddress, pickupLat, pickupLng, deliveryAddress, deliveryLat, deliveryLng, expiresAt}` from `dispatch_orders`, or 204.
  - `GET /api/v1/couriers/{id}/deliveries/current`: 200 `{orderId, pickedUp, …}` with the same pickup and delivery fields, from the accept until the order is delivered, or 204 (#236).
  - `POST …/offers/{offerId}/accept` and `decline`.
  - A late accept is blocked by `UPDATE … AND expires_at > now()` and returns 409 `OFFER_CLOSED`. Another courier's offer returns 404 `OFFER_NOT_FOUND`; a repeat returns 200 no-op.
  - Accept locks the courier, then the offer, then `dispatch_orders`. A courier who is not BUSY (OFFLINE while the offer is open) gets 409 `COURIER_NOT_BUSY` and the offer stays open.
  - Accept sets `dispatch_orders` to `ASSIGNED` and publishes `CourierAssigned`. The order-module listener sets `orders.courier_id`.
  - Decline frees the courier (see M3-1) and dispatches again.
  - The `contracts` package is created: `OrderPlaced`, `OrderCancelled`, `OrderReady` and `Actor` move there from `order`, and `CourierAssigned` is added there, so order and dispatch never depend on each other (ADR-0008).
  - `dropoff_dispatch_duration_seconds` is computed later (M6-1) from `ready_at`.
- Tests: ITs for accept, decline, a late accept, the wrong courier and a repeat; `ModularityTest`, plus a test that `contracts` holds only records and enums with no Spring.
- Decisions: #11, #42, ADR-0008.

**M3-4 Timeout, offline and reassignment.**
- Scope:
  - A timeout job every 5 s (`SKIP LOCKED`): the offer becomes TIMED_OUT, the courier OFFLINE, and the order is dispatched again.
  - OFFLINE with an open offer declines it.
  - OFFLINE while `ASSIGNED` publishes `CourierUnassigned`: `dispatch_orders` goes back to `WAITING`, and the order listener clears `courier_id`.
  - OFFLINE while `PICKED_UP` returns 409 `COURIER_HAS_ACTIVE_DELIVERY`.
  - A job every 30 s does the same for a courier with an `ASSIGNED` order who has sent no location for 5 min: they become OFFLINE and the order is dispatched again. A picked-up order is never taken (#236).
- Tests: ITs for each path.
- Decisions: #3, #11, #14, #42.

**M3-5 Pickup and delivery.**
- Scope:
  - Courier `pick-up` / `deliver` commands in the order module (wrong courier: 404; deliver before pick-up: 409). They publish `OrderPickedUp` and `OrderDelivered`.
  - Dispatch listeners set `dispatch_orders` to `PICKED_UP`, then `DONE`. Delivery frees the courier (see M3-1).
- Tests: ITs for each path, including the OFFLINE-after-pickup 409.
- Decisions: #10, #11, #42.

**M3-6 Simulator: seed and bots.**
- Scope:
  - `tools/simulator`: Java 21, `HttpClient`, Jackson, no Spring. It runs with `./gradlew :tools:simulator:run --args=…`.
  - `seed` creates the Austin data through the API: 10 merchants × 8 items, 50 customers, 30 couriers.
  - `run` drives three kinds of bot:
    - Customer bots place 6 orders/min.
    - Merchant bots poll `GET /merchants/{id}/orders?status=PLACED` every 3 s, then step through after 5–20 s.
    - Courier bots poll offers every 2 s and answer 80/15/5 accept/decline/ignore. They travel at about 30 km/h in a straight line and send a location every 3 s. After a timeout sets a bot OFFLINE, it goes AVAILABLE again 30 s later.
  - A fixed random seed. `seed` writes the created ids to `.simulator/state.json`, and `run` reads them.
- Tests: unit tests for the movement and decision logic; a manual end-to-end run documented in the PR.
- Decisions: #33, #42.

## M4 — Live tracking

Goal: customers watch their order and courier move live.

**M4-1 STOMP status updates.**
- Scope:
  - STOMP over raw WebSocket at `/ws` (order module; no SockJS).
  - Every status change, including SYSTEM cancels, is sent as a `STATUS` message to `/topic/orders/{id}`.
  - `StompClientGuard`: clients may only send `CONNECT`/`STOMP`, `SUBSCRIBE`, `UNSUBSCRIBE`, `DISCONNECT` and heartbeats (never `SEND` or `MESSAGE`), may only `SUBSCRIBE` to `/topic/orders/{id}` (no wildcards), with at most 50 subscriptions per session; inbound frames are capped at 8 KiB.
- Tests: an IT with a STOMP client receiving each status.
- Decisions: #3, #13, #42.

**M4-2 Courier location stream.**
- Scope:
  - Dispatch publishes `CourierLocationUpdated` only while the courier's `dispatch_orders` row is `ASSIGNED` or `PICKED_UP`.
  - At most one per courier every 5 s (`SET courier:{id}:loc-pub 1 NX EX 5`).
  - A plain `@EventListener` (no registry). The order module sends it as a `LOCATION` message.
- Tests: an IT where updates at 0 s, 2 s and 6 s give 2 messages and 3 Postgres writes.
- Decisions: #12, #15, #42.

**M4-3 Simulator watch.**
- Scope: `simulator watch <orderId>` prints the `STATUS` and `LOCATION` messages, using a small STOMP client over `java.net.http.WebSocket`.
- Tests: a manual check documented in the PR.
- Decisions: #33, #42.

## M5 — Kafka & service split

Goal: three services talking through durable events. Each PR leaves a working system.

**M5-1 Kafka inside the app.**
- Scope:
  - `apache/kafka:4.4.0` (KRaft) in Compose with `auto.create.topics.enable=false`.
  - `NewTopic` beans:
    - `order-events`, `courier-events` and `courier-locations` (key orderId; 7 days, 7 days and 1 hour).
    - `merchants` and `menu-items` (compacted).
    - `<topic>.DLT` (14 days).
    - All topics have 3 partitions and RF 1.
  - Producers: `spring-modulith-events-kafka`, routing each event to `<topic>` keyed by its orderId through an `EventExternalizationConfiguration` bean (not `@Externalized` on the records: `contracts` carries no Spring, ADR-0008); `CourierLocationUpdated` sent with `KafkaTemplate`. JSON with logical type names.
  - Cross-module listeners become Kafka consumers in groups `order-service` and `dispatch-service`.
  - Migration `processed_events(consumer_group, event_id, processed_at, PK(consumer_group, event_id))`. An hourly job deletes rows older than 14 days in batches (#238).
  - `DefaultErrorHandler`: 3 redelivery attempts (1/2/4 s), then the DLT.
  - `ops/kafka/replay-dlt.sh`.
- Tests: Testcontainers Kafka ITs:
  - an event is sent after commit and not after a rollback;
  - a duplicate is skipped;
  - a poison message ends in the DLT;
  - the whole order flow still passes.
- Decisions: #15, #32, #42, ADR-0006.

**M5-2 Contracts and web-common.**
- Scope:
  - The `contracts` package (created in M3-3, ADR-0008) moves into its own Gradle module `contracts`, with no Spring on its classpath. The rules stay: records only, no Spring, additive changes only.
  - `DomainException`, the advice and the paging limits move to `libs/web-common`.
  - Still one app.
- Tests: all existing tests stay green.
- Decisions: #31, ADR-0008.

**M5-3 Order module uses merchant copies.**
- Scope:
  - The merchant module publishes `MerchantChanged` and `MenuItemChanged` to the compacted topics.
  - The order module fills `merchant_copies` (merchant_id, name, address, open, lat, lng) and `menu_item_copies` (menu_item_id, merchant_id, name, price_cents, available) from them, rebuilding by replay from offset 0 when empty.
  - Order validation and `OrderReady` fields now come from the copies (`MERCHANT_UNKNOWN` = not in `merchant_copies`).
  - Local databases are reset and reseeded (`docker compose down -v`, then `seed`), so every merchant and item emits its first event. There is no backfill job.
  - Still one app.
- Tests: ITs for copy rebuild and validation from the copies.
- Decisions: #16, #42, ADR-0007.

**M5-4 Extract dispatch-service.**
- Scope:
  - `services/dispatch` on port 8083 with `dispatch_db`, owning `couriers`, `offers`, `dispatch_orders`, its own `event_publication` / `processed_events`, and Redis.
  - A Postgres init script creates the three databases and users. Run `docker compose down -v` and reseed, because the script runs only on an empty volume.
  - Each service has its own Flyway baseline in its own database. The remaining app keeps its current database until M5-6.
  - Drop the FKs between dispatch and order tables, both directions (including `orders.courier_id`).
  - The simulator gets a base URL per service and a `smoke --orders 5 --timeout 5m` mode, wrapped by `ops/smoke/full-flow.sh`. Smoke seeds if there's no state file, runs its own merchant and courier bots, and exits non-zero unless all orders are DELIVERED.
- Tests: service ITs; the smoke script, run manually.
- Decisions: #16, #31, #42, ADR-0003, ADR-0007.

**M5-5 Extract merchant-service.**
- Scope:
  - `services/merchant` on port 8081 with `merchant_db` (`merchants`, `menu_items`).
  - Drop the FKs from `order_lines` and `orders` to merchant tables.
- Tests: service ITs; ordering works while merchant-service is stopped; smoke script.
- Decisions: #16, ADR-0007.

**M5-6 Remaining app becomes order-service.**
- Scope:
  - Rename `app/` to `services/order`: port 8082, `order_db`, WebSocket.
  - Each service keeps a Modulith verify test.
  - Fresh databases seeded by the simulator; no data migration.
- Tests: all service ITs; smoke script.
- Decisions: #16, #31, ADR-0007.

## M6 — Ops

Goal: containers, published images and dashboards.

**M6-1 Metrics.**
- Scope:
  - Actuator `/actuator/prometheus` and Prometheus v3.13.5 in Compose (15 s scrape).
  - All `dropoff_*` metrics from #34. Each service computes its own gauges with one SQL query cached 15 s (dispatch: waiting orders and couriers; order: in-preparation orders). `dropoff_dispatch_duration_seconds` is accept time minus `ready_at`.
  - `dropoff_dlt_messages_total{topic}`, incremented by each dead-letter recoverer.
  - Percentile histograms on `http_server_requests_seconds`.
- Tests: ITs asserting the metric names exist and the counters move.
- Decisions: #34, #42.

**M6-2 Grafana as code.**
- Scope:
  - `ops/grafana/provisioning/`: the datasource, the dashboard JSON (9 panels) and 3 alert rules:
    - oldest waiting order > 15 min;
    - `dropoff_dlt_messages_total` increase in 5 min;
    - p95 > 500 ms for 5 min.
  - Alerts show in the UI only.
- Tests: Compose starts Grafana with the dashboard loaded (manual check plus a screenshot in the PR).
- Decisions: #13, #34, #42.

**M6-3 Dockerfiles and the demo profile.**
- Scope:
  - One Dockerfile shared by the three services (jar name and port as build args): layered jar extract, non-root
    user. The runtime is a `jlink` cut of Temurin 21 on Alpine, per #36 (amended): on the full
    `eclipse-temurin:21-jre-alpine` the service images measured 305-315 MB, over the 300 MB limit.
  - A Dockerfile for the simulator.
  - Compose runs the images in profile `services`. Profile `demo` adds the simulator, which seeds if there's no state
    file and then runs. A plain `docker compose up` still starts only the infrastructure.
- Tests: CI builds each image and checks it is under 300 MB.
- Decisions: #33, #36, #42.

**M6-4 Publish to GHCR and the CI smoke test.**
- Scope:
  - After build and tests pass, a workflow pushes the public images `ghcr.io/danie1le/dropoff-<service>`: `sha-<short>` and `main` on main; `<version>` and `latest` on `v*` tags.
  - PRs build but don't push. linux/amd64; `GITHUB_TOKEN` with `packages: write`.
  - CI runs `ops/smoke/full-flow.sh` against Compose.
- Tests: the workflow run on main shows the pushed tags and a green smoke step.
- Decisions: #36, #42.

## M7 — Performance

Goal: measured load and one or two measured wins.

**M7-1 Load test harness.**
- Scope:
  - `ops/k6/` scripts:
    - `place-orders`: 5→50 orders/s over 10 min.
    - `browse`: 100 req/s for 5 min.
    - `order-history`: deep pages, 50 req/s for 5 min.
    - These are `LOAD_PROFILE=full`. Runs default to `short` (about 1 min at a fifth of the rate), since the dev
      machine is low on memory.
  - Thresholds: p95 < 300 ms, errors < 1%.
  - Compose profile `load` (`grafana/k6:2.3.0`), capped at 256 MB.
  - `ops/perf/seed-history.sql` (200k orders: 100 customers with 2,000 each, so deep pages exist).
  - `pg_stat_statements` enabled.
- Tests: each script runs to completion locally.
- Decisions: #35.

**M7-2 Baseline.**
- Scope:
  - The median of 3 runs per scenario: throughput, p50/p95/p99, errors, dispatch p95 and the top 5 queries.
  - Hardware and SHA recorded.
  - The simulator seeds 30 couriers, which saturate far below 10 orders/s, so dispatch p95 mostly measures courier capacity. Record the courier count with the result, or seed more couriers for the run.
  - `docs/perf/README.md` started.
- Tests: none; this is a measurement PR.
- Decisions: #35.

**M7-3 and M7-4 Optimizations (one or two PRs).**
- Scope:
  - Pick from: index, cache, batching, offset to keyset paging, location writes to Redis.
  - Choose by the share of the worst p95 each explains (`pg_stat_statements` + `EXPLAIN (ANALYZE, BUFFERS)`).
  - The PR body carries the before/after table.
- Tests: existing tests stay green; numbers come from the same k6 harness.
- Decisions: #35.

**M7-5 Write-up.**
- Scope:
  - `docs/perf/README.md` complete: setup, baseline, each change with EXPLAIN, the after numbers and the % change.
  - A summary table at the top of `docs/perf/README.md`; the main README links to it (M8-2).
- Tests: none; this is a docs PR (links checked by review).
- Decisions: #35.

## M8 — Polish

Goal: a repo a reviewer can understand at a glance.

**M8-1 Swagger completeness.**
- Scope: every endpoint has a summary, examples and its error codes, in all three services.
- Tests: an IT per service that `/v3/api-docs` lists all endpoints.
- Decisions: #8, #42.

**M8-2 README.**
- Scope:
  - The 15 sections from #37.
  - A Mermaid architecture diagram.
  - A quick start: ports 8081/8082/8083, Swagger URLs, Grafana on 3000, the `demo` profile.
  - Known gaps: no auth, no payments.
  - Link the performance summary table at the top of `docs/perf/README.md` (M7-5 hand-off).
- Tests: none; this is a docs PR (the quick start is followed once from a clean clone).
- Decisions: #37.

**M8-3** was dropped; the number is not reused.

**M8-4 Demo media.**
- Scope:
  - A demo GIF under 30 s and under 10 MB (simulator `watch` + Grafana). It is a composite, not a screen recording: `ops/media/capture.ps1` stitches timed headless Grafana screenshots and the real `watch` output with ffmpeg in Docker. An optional ScreenToGif re-record may replace it.
  - Screenshots of Swagger, Grafana and the k6 summary in `docs/media/`.
- Tests: none; this is a docs PR.
- Decisions: #37.

## M9 — Web frontend

Goal: a customer orders and watches the delivery live in a browser.

Status: done. M9-1 to M9-9 are merged; the README shows the app and its measured numbers.

The web app lives in `web/` (React + TypeScript, Vite, Tailwind, React Router, TanStack Query), outside the Gradle build. An nginx container in the `demo` profile serves it on `127.0.0.1:8080` and proxies the APIs from the same origin (ADR-0009). No Java changes in this milestone.

**M9-1 Browse merchants in the browser, served same-origin.**
- Scope:
  - `web/` with strict TypeScript; one npm script each for lint, typecheck, test and build. Node pinned in `.nvmrc`.
  - API types generated from each service's `/v3/api-docs/v1` with `openapi-typescript`, committed, with a script to regenerate them.
  - The merchant list: name, address, Open/closed, paged, with loading and error states.
  - nginx image (`ghcr.io/danie1le/dropoff-web`) in profile `demo`: `/api/merchant/v1/`, `/api/order/v1/`, `/api/dispatch/v1/` to each service's `/api/v1/`, `/ws` to order with the WebSocket upgrade, and a client-side routing fallback. The Vite dev server proxies the same paths to localhost.
  - CI: a `web` job (install, lint, typecheck, unit tests, build); the web image is built and published with the others. `web` is proposed as a required check on `main`; the ruleset changes only after the repo owner approves it.
  - ADR-0009, the glossary terms Live Tracking and Courier Location, and this milestone in the plan and the roadmap.
- Tests: screen test (React Testing Library + MSW) of the merchant list: list, paging, error message.
- Decisions: #153, #163, ADR-0009.

**M9-2 End-to-end test harness in CI.**
- Scope: Playwright against the Compose stack through nginx (`http://localhost:8080`, overridable). CI runs it in `build` after the smoke test, while the stack is up, and uploads the report and traces on failure.
- Tests: the merchant list loads through nginx and shows the seeded merchants. No map tiles, no fixed sleeps.
- Decisions: #153, #163.

**M9-3 Create and switch customers.**
- Scope: create customer (name, address text, a map click for the location, limited to 8 km around downtown Austin); customer ids kept in local storage; a switcher picks the current customer or creates another.
- Tests: screen tests for create, the demo-area limit, validation messages and switching.
- Decisions: #153, #163.

**M9-4 Place an order from a merchant's menu.**
- Scope: the menu with prices, quantities and a running total; closed merchants and unavailable menu items shown but not orderable; one `Idempotency-Key` per attempt, reused on retry and double submit; Problem Details codes as sentences; `/orders/{id}` from REST; order-not-found page.
- Tests: screen tests for the menu, totals, key reuse, error messages and order-not-found.
- Decisions: #153, #163.

**M9-5 Live status timeline.**
- Scope: subscribe to `/topic/orders/{id}` before the REST load; one pure fold of the REST order and `STATUS` messages (never backwards, repeats ignored, Delivered and Cancelled final); time and actor per step; "finding a courier" on Ready; connection indicator and reload after a reconnect; unsubscribe when final or on leaving.
- Tests: fold unit tests, a tracking screen test with a fake STOMP client, and end to end: an order placed in the UI reaches Delivered while the test plays merchant and courier through REST.
- Decisions: #153, #163.

**M9-6 Courier on the map.**
- Scope: Leaflet map with merchant, delivery address and courier markers; OpenStreetMap tiles with attribution, URL from `VITE_TILE_URL`; courier marker from `LOCATION` messages, replaced on a new courier id, "last seen" and faded after 15 s without a location.
- Tests: fold unit tests (swap, fade, "finding a courier" cleared), a marker screen test, and end to end: the marker appears and moves. No tiles in tests.
- Decisions: #153, #163.

**M9-7 Cancel an order.**
- Scope: Cancel shown only while Placed or Accepted, through the customer-cancel endpoint; the Cancelled step on the timeline with the customer as actor; a 409 shows a sentence and reloads the order.
- Tests: screen tests for visibility per status, a successful cancel and the 409.
- Decisions: #163.

**M9-8 Your orders.**
- Scope: the current customer's orders newest first, paged, with status, merchant and total, each opening `/orders/{id}`; an empty state, and a prompt when there is no customer.
- Tests: screen tests for the list, paging, empty state and navigation.
- Decisions: #163.

**M9-9 README, overview and measured numbers.**
- Scope: a README frontend section with screenshots and a short GIF from a real run, `:8080` in the quick start; measured test counts, end-to-end time and CI times; `PROJECT_OVERVIEW.md` updated; M9 marked done.
- Tests: none; this is a docs PR. No number is estimated.
- Decisions: #153, #163.

## M10 — Web redesign

Goal: the web app follows Apple's Human Interface Guidelines, loads less, and the README shows it as it ships.

Status: done. M10-1 to M10-8 are merged, with the fixes from a review of the whole milestone (#217); the README shows the redesigned app and its measured numbers.

The design system is `docs/web/DESIGN.md`; colors, type and radii are tokens in `web/src/index.css`, and screens use nothing else. No Java changes in this milestone.

**M10-1 Tokens, system type, app shell and design document.**
- Scope: color, type and radius tokens with light, dark and increased-contrast values; system fonts instead of a font host, with the content security policy tightened to match; a one-row header; shared buttons and links; `docs/web/DESIGN.md` rewritten for the redesign.
- Tests: screen tests for the header, the customer switcher and the shared rows; the screen and end-to-end tests stay green.
- Decisions: #199.

**M10-2 Compress responses in nginx, checked in CI.**
- Scope: gzip for HTML, JavaScript, CSS, JSON and SVG in `web/nginx.conf`; a CI step fails if the main bundle is served without `Content-Encoding: gzip`.
- Tests: the CI check, run against nginx with compression on and off.
- Decisions: #199.

**M10-3 Merchants as a grouped list.**
- Scope: merchants as rows in a grouped list, two columns from 1024 px, the whole row one link.
- Tests: screen tests for the list, paging and the row link, and the end-to-end merchant list test.
- Decisions: #199.

**M10-4 Merchant page with the order bar.**
- Scope: an order bar with the running total and Place order, sticky at the bottom on a phone and an order summary beside the menu on a desktop; focus is never hidden behind it.
- Tests: screen tests for the bar and its lines, and an end-to-end test that tabs down the menu at phone size.
- Decisions: #199.

**M10-5 Create customer in two columns.**
- Scope: the form and the map side by side on a desktop; map instructions that work on any device.
- Tests: the create customer screen tests, updated for the new layout and instructions.
- Decisions: #199.

**M10-6 Order tracking: status line, route strip and signal color.**
- Scope: a status sentence under the order number, the route strip from merchant to courier to delivery address, and the map in the right column on a desktop; orange marks only what is moving.
- Tests: unit tests for the route strip state (a pure function of live tracking, like the fold) and screen tests for the status line and strip.
- Decisions: #199.

**M10-7 Your orders with the time placed.**
- Scope: orders as a grouped list with merchant, time placed, status and total.
- Tests: screen tests for the rows, including a time zone other than UTC.
- Decisions: #199.

**M10-8 README: screenshots, demo video and measured numbers.**
- Scope: new screenshots of every screen at 1440 and 390 px, a new demo GIF and MP4 from a real run, Lighthouse scores, first-load size, test counts and CI time from the final commit, and status-to-screen latency measured again; M10 marked done.
- Tests: none; this is a docs PR. No number is estimated.
- Decisions: #199.

## M11 — Live demo & reliability

Goal: anyone can try the app in a browser, no order waits forever, and anyone can repeat the measurements.

Status: the live demo and all 16 tickets of the spec (#235 to #250) are merged. Three fixes are in review; after them come one measurement and one question.

**Live demo** (#222 to #225, #228).
- The web app on GitHub Pages, with the three services simulated in the browser, and a banner that says so. CI runs a smoke test of the demo build on every pull request.

**Dispatch and events.**
- A courier who becomes free is offered the order in range that has waited longest (#235).
- An order is taken back when its courier disappears before pickup, and a courier can ask for their current delivery (#236).
- Events that Kafka refused are sent again without a restart, with an alert when they wait too long (#237).
- Processed events are deleted after 14 days (#238).
- Prices have a limit, so checkout never fails on a huge total (#239).

**Web app and demo.**
- Live tracking notices a dead connection, and browsers reconnect at different moments (#240).
- Pages open at the top and take focus (#241); long names wrap and times show their date (#242); small input faults are fixed (#243).
- Order again, and Your orders follows orders still on their way (#244).
- The delivery address shows before ordering (#245).
- The demo answers as the services do, and its links explain themselves (#246); the page has an icon, a description and a link preview (#247).

**CI, tests and measurements.**
- A shorter smoke test (#248), and the integration tests in their own required job (#272).
- Tests that repeated other tests are gone (#249).
- Scripts run the crash test and the live update measurement again (#250).

Decisions: #234.

### Still open

As of 2026-12-31:

| What | State |
|---|---|
| Services wait for the real Postgres server on an empty volume (#274) | In review |
| Crash test: no automatic cancellations during the drain (#275); repeated events are reported, not failed (#276) | In review |
| Run the crash test again with the corrected script (#278) | Next; waits for #274, #275 and #276 |
| Find out why order-service restarts slowly when many events are unsent (#279) | Waits for #278 |

---

## Out of scope

Authentication and authorization (a known gap noted in the README; it needs its own spec), payments and refunds, an API gateway service (the web app's nginx is a same-origin proxy for the browser, and each service still owns its port), a maximum delivery distance, widening the dispatch radius, image vulnerability scanning, and the stretch goals (ETA, batching, surge pricing, Kotlin service, hosted deploy, broadcast offers, road-distance routing). See the map's Out of scope section.
