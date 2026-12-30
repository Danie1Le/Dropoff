# Dropoff

Dropoff is a delivery-marketplace backend. Customers place orders, merchants prepare them, and couriers deliver them.
The backend is split into three Spring Boot services that talk through REST and Kafka events. A React web app lets a
customer order and watch the courier on a map. Dropoff runs locally with Docker Compose at no cost.

**[Live demo](https://danie1le.github.io/Dropoff/)**: the web app in your browser with the services simulated in the
page, so an order goes from placed to delivered in about 30 seconds. Nothing to install and no account. The real system
(three services, Kafka and Postgres) runs with Docker Compose, as the [quick start](#quick-start) shows.

## Demo

![Demo: simulator watch beside the Grafana dashboard](docs/media/demo.gif)

The GIF shows `simulator watch <orderId>` printing an order's live messages next to the Grafana dashboard as orders
come in. It plays about 6x faster than real time: each frame shows for 2 s and is a headless screenshot taken about 12 s
after the one before. The frames are joined with ffmpeg, so it is a timed sequence of screenshots, not a screen
recording. Rebuild it with `ops/media/capture.ps1` while the demo stack runs. To watch it live, follow the
[quick start](#quick-start) and [Running the simulator](#running-the-simulator).

![Grafana overview dashboard with the demo bots running](docs/media/grafana-overview.png)

| Swagger UI (order-service) | k6 `place-orders.js` summary |
|---|---|
| ![Swagger UI](docs/media/swagger-order.png) | ![k6 summary](docs/media/k6-summary.png) |

The k6 summary was captured on a laptop with about 2 GB of free memory, and its p95 threshold fails. The clean
baseline (the median of 3 runs, with every threshold passing) is in [docs/perf/README.md](docs/perf/README.md). To
refresh the screenshot, run `ops/media/capture.ps1 -K6Only` on an idle machine.

## Features

- **Merchants and menus:** create merchants and menu items, and toggle item availability.
- **Orders:** placing an order is idempotent, each line keeps a snapshot of its price, and orders move through their
  statuses with path-scoped commands (`/merchants/{id}/orders/...`).
- **Dispatch:** each ready order is offered to the nearest available courier, found with Redis geo queries. An offer
  can be declined or time out, and reassignment then dispatches the order again. A courier who becomes free is offered
  the order in range that has waited longest.
- **Events:** services talk through Kafka (`order-events`, `courier-events`, `courier-locations`, `merchants`,
  `menu-items`), with a transactional outbox, idempotent consumers, retries and dead-letter topics.
- **Live tracking:** STOMP over WebSocket (`ws://localhost:8082/ws`) pushes order status and courier location.
- **Web app:** a React app on http://localhost:8080 to order from a menu and follow the order live on a map
  ([details](#web-app)).
- **OpenAPI:** every endpoint is documented in Swagger UI, one per service.
- **Monitoring:** Micrometer metrics, Prometheus, and a provisioned Grafana dashboard with alert rules.
- **Load tests:** k6 scripts and a measured before-and-after write-up of an optimization.
- **Simulator:** customer, merchant and courier bots, plus a full-flow smoke test that CI runs.

## Web app

A customer opens http://localhost:8080, picks a merchant, adds items from its menu and places the order from the order
bar. The order page then leads with where the order is: a sentence such as "On its way to you", and a route strip from
the merchant through the courier to the delivery address that fills as the order moves. Below it, a timeline lists the
statuses, each with its time and who made the change when the page knows them. A map shows the merchant, the delivery
address and the courier, which moves as location updates arrive. The customer can cancel the order while it is still
Placed or Accepted, and **Your orders** lists their orders, newest first, with the merchant and the time each was
placed. The app has a light and a dark theme and follows Apple's Human Interface Guidelines; its design system is
[docs/web/DESIGN.md](docs/web/DESIGN.md).

https://github.com/user-attachments/assets/83a57393-d98e-4532-b27e-9af574f9954a

A 21 s overview: ordering in the live demo (simulated services), then the measured numbers from the real stack.

[Watch the full demo (MP4, 45 s)](docs/media/web-demo.mp4): a customer drops a pin on the Austin map, orders from a
menu, then watches the route strip fill and the courier cross the map until the order is delivered. It was recorded from
the app on the Compose stack at commit `ac5ced5`, with the merchant and courier steps sent over REST as in the
end-to-end test. Typing, clicks and the courier's moves play at real speed; the waits between steps (Kafka hand-offs,
dispatch, and the 5 s gap between courier locations) are cut, so the video runs 45 s where the run took 91 s.

[Watch how an order moves through Dropoff (MP4, 91 s, narrated)](docs/media/dropoff-explained.mp4): the web app,
order-service and its outbox, Kafka, dispatch, and the live updates back to the tracking page, with the
[crash test](docs/perf/crash-test.md) and the measured latency. Every number in it comes from this README or the crash
test write-up.

| Merchants | Merchants on a phone, dark mode |
|---|---|
| ![Merchants as a grouped list in two columns](docs/media/web-merchants.png) | <img src="docs/media/web-merchants-phone-dark.png" alt="Merchants list on a phone in dark mode" width="260"> |

| Merchant page with the order bar | On a phone, the bar stays at the bottom while the menu scrolls |
|---|---|
| ![Menu with quantities beside the order bar and its total](docs/media/web-merchant.png) | <img src="docs/media/web-merchant-phone.png" alt="Menu on a phone with the total and Place order in a bar at the bottom" width="260"> |

| Create customer, with a map pin | On a phone |
|---|---|
| ![Create customer form beside the map with a pin inside the demo area](docs/media/web-create-customer.png) | <img src="docs/media/web-create-customer-phone.png" alt="Create customer form above the map on a phone" width="260"> |

| Tracking, picked up: the route strip and the courier on the map | On a phone |
|---|---|
| ![Order page saying On its way to you, with the route strip half filled and the courier between the merchant and the pin](docs/media/web-tracking.png) | <img src="docs/media/web-tracking-phone.png" alt="Order page on a phone with the status line, route strip and map" width="260"> |

| Tracking, delivered, dark mode | On a phone, dark mode |
|---|---|
| ![Delivered order page in dark mode with the route strip full](docs/media/web-tracking-delivered-dark.png) | <img src="docs/media/web-tracking-delivered-phone-dark.png" alt="Delivered order page on a phone in dark mode" width="260"> |

| Your orders | On a phone, dark mode |
|---|---|
| ![Your orders with merchant, time placed, status and total](docs/media/web-your-orders.png) | <img src="docs/media/web-your-orders-phone-dark.png" alt="Your orders on a phone in dark mode" width="260"> |

The screenshots are 1440 and 390 px wide and come from the same run as the demo, at commit `ac5ced5`. The map tiles
come from OpenStreetMap, so the map needs an internet connection.

**Open it.** Start the demo profile (see the [quick start](#quick-start)) and go to http://localhost:8080. There is no
login: a new customer is created in the app, their pin is limited to 8 km around downtown Austin (where the simulator
puts its merchants), and the customers you created are remembered in the browser's local storage. The `web` container
builds the app inside Docker, so you do not need Node to run it.

**Or try it without Docker.** The [live demo](https://danie1le.github.io/Dropoff/) is this app built with
`npm run build:demo` and published to GitHub Pages. Its requests and live messages go to a simulation in the page
(`web/src/demo`) that answers with the services' shapes and error codes and moves each order through the real statuses.
It is not the backend: there is no Kafka or database, the 10 merchants and 30 couriers are fixed, couriers cover their
route in about 18 s instead of driving at 30 km/h, and nothing it shows is a measurement. The map tiles still come from
OpenStreetMap.

**Dev mode.** To work on the app, build the jars as in the quick start and start the three services with
`docker compose --profile services up -d --build`. Then:

```bash
cd web
npm ci
npm run dev        # http://localhost:5173, with hot reload
npm test           # unit and screen tests (Vitest)
npm run build:demo # the GitHub Pages demo, into dist-demo
npm run e2e:demo   # its smoke test: one order followed to Delivered in a real browser
```

Node comes from `web/.nvmrc`. Vite proxies `/api/<service>/v1/...` and `/ws` to the services on localhost, the same
paths nginx proxies in Compose.

The end-to-end tests (Playwright, `npm run e2e` in `web/`) drive the app through nginx on http://localhost:8080, so
they need the demo profile, not just `--profile services`: `docker compose --profile demo up -d --build`. Install the
browser once with `npx playwright install chromium`. `E2E_BASE_URL` points the tests at another address.

**Same origin.** The browser only talks to nginx. nginx serves the built app and forwards `/api/merchant/v1/`,
`/api/order/v1/`, `/api/dispatch/v1/` and `/ws` to the matching service, so the services need no CORS settings and the
STOMP endpoint keeps its same-origin check. The services still publish their own ports. The reasons are in
[ADR-0009](docs/adr/0009-web-frontend-same-origin-proxy.md).

## Architecture

Three services, no gateway. Each owns its own database (`merchant_db`, `order_db`, `dispatch_db`) and logs in as its own
Postgres user. Services never read each other's tables; they exchange events (ADR-0007). The browser reaches them only
through nginx, which serves the web app and proxies the APIs from one origin (ADR-0009).

```mermaid
graph LR
  Br["Browser"]
  N["web: nginx :8080<br/>React app + proxy"]
  Sim["Simulator / curl / k6"]

  subgraph Services
    M["merchant-service :8081"]
    O["order-service :8082<br/>REST + STOMP /ws"]
    D["dispatch-service :8083"]
  end

  K[("Kafka<br/>order-events, courier-events,<br/>courier-locations, merchants, menu-items")]
  PG[("Postgres<br/>merchant_db, order_db, dispatch_db")]
  R[("Redis<br/>courier geo index")]
  P["Prometheus :9090"]
  G["Grafana :3000"]

  Br -->|HTTP, WebSocket| N
  N -->|/api/merchant/v1| M
  N -->|/api/order/v1, /ws| O
  N -->|/api/dispatch/v1| D

  Sim -->|REST| M
  Sim -->|REST| O
  Sim -->|REST| D
  Sim -.->|STOMP| O

  M --> PG
  O --> PG
  D --> PG
  D --> R

  M -->|MerchantChanged, MenuItemChanged| K
  O -->|OrderPlaced ... OrderReady, OrderDelivered| K
  D -->|CourierAssigned, CourierUnassigned,<br/>CourierLocationUpdated| K
  K -->|merchant and menu copies| O
  K -->|OrderReady, order lifecycle| D
  K -->|courier events and locations| O

  P -->|scrapes /actuator/prometheus| M
  P --> O
  P --> D
  G --> P
```

- **merchant-service** owns merchants and menu items, and publishes changes to two compacted topics.
- **order-service** owns customers, orders and the order history. It validates and prices orders from local copies of
  merchants and menu items, so ordering keeps working while merchant-service is down. It also owns the WebSocket.
- **dispatch-service** owns couriers, offers and the Redis geo index. It reacts to `OrderReady`, offers the order to the
  nearest courier, and reassigns on a decline or a timeout.
- **web** is nginx with the built React app in `web/`. It holds no data: it serves the app and proxies the three APIs
  and `/ws`.

## Tech stack

| Layer | Technology |
|---|---|
| Language | Java 21 |
| Framework | Spring Boot 4 (Web MVC, Data JPA, Validation, Actuator, WebSocket/STOMP), Spring Modulith |
| Build | Gradle (Kotlin DSL), Spotless, Error Prone, NullAway |
| Database | PostgreSQL 18, Flyway migrations |
| Cache and geo | Redis 8 (`GEOADD`, `GEOSEARCH`) |
| Messaging | Kafka 4 in KRaft mode (no ZooKeeper) |
| API docs | springdoc-openapi (Swagger UI) |
| Web app | React 19, TypeScript, Vite, Tailwind, React Router, TanStack Query, Leaflet, STOMP over WebSocket; served by nginx |
| Testing | JUnit 5, Mockito, Testcontainers; Vitest, React Testing Library and MSW; Playwright |
| Load testing | k6 |
| Containers | Docker, Docker Compose, images on GHCR |
| CI/CD | GitHub Actions: checks, image build, Compose smoke test, integration tests, publish |
| Monitoring | Micrometer, Prometheus, Grafana |

## Quick start

You need Docker (with Compose) running. The first build also downloads a JDK 21 through the Gradle toolchain if you
have none. Give Docker about 4 GB of memory: each service container is capped at 512 MB.

```bash
git clone https://github.com/Danie1Le/Dropoff.git
cd Dropoff

# build the jars the images copy, then start infrastructure, the three services, the simulator and the web app
./gradlew :services:merchant:bootJar :services:order:bootJar :services:dispatch:bootJar :tools:simulator:installDist
docker compose --profile demo up -d --build

docker compose logs -f simulator     # seeds once, then the bots place and deliver orders
```

Then open the web app at http://localhost:8080 (see [Web app](#web-app)). Its image builds the React app inside Docker.

| What | URL |
|---|---|
| Web app | http://localhost:8080 |
| merchant-service | http://localhost:8081 |
| order-service | http://localhost:8082 (WebSocket at `ws://localhost:8082/ws`) |
| dispatch-service | http://localhost:8083 |
| Swagger UI, merchant | http://localhost:8081/swagger-ui.html |
| Swagger UI, order | http://localhost:8082/swagger-ui.html |
| Swagger UI, dispatch | http://localhost:8083/swagger-ui.html |
| Grafana (no login; `admin`/`admin` to edit) | http://localhost:3000 |
| Prometheus | http://localhost:9090 |

Compose profiles:

- no profile: only the infrastructure (Postgres, Redis, Kafka, Prometheus, Grafana), so you can run services from source
  with `./gradlew :services:<merchant|order|dispatch>:bootRun`.
- `--profile services`: infrastructure plus the three service containers.
- `--profile demo`: the same, plus the simulator and the web app (nginx on `127.0.0.1:8080`).

Stop everything and drop the data and the simulator's state:

```bash
docker compose --profile demo down -v
./gradlew --stop
```

To pull the published images instead of building, see the comment at the top of `compose.yaml`.

## Running the simulator

The simulator (`tools/simulator`) has four commands: `seed`, `run`, `smoke` and `watch <orderId>`. The `demo` profile
runs `seed` once and then `run` for you. From the host, against the published ports:

```bash
./gradlew :tools:simulator:run --args="seed"                 # merchants, menus, customers and couriers
./gradlew :tools:simulator:run --args="run"                  # customer, merchant and courier bots (runs until Ctrl+C; add --duration 10m to stop)
./gradlew :tools:simulator:run --args="watch 1"              # live STATUS and LOCATION messages for order 1
docker compose --profile demo run --rm simulator smoke       # full-flow check: exits 0 if 5 orders are DELIVERED
```

Options include `--orders-per-minute`, `--speed-kmh`, `--duration`, `--orders`, `--timeout` and one URL per service.
Couriers drive at 30 km/h by default, so the first deliveries take a few minutes. Watch `delivered=` climb in the demo logs.
The host simulator keeps its ids in `.simulator/state.json`; delete that file after `docker compose down -v`.

## Order lifecycle and event flow

```
PLACED -> ACCEPTED -> PREPARING -> READY -> PICKED_UP -> DELIVERED      (or CANCELLED)
```

1. A customer calls `POST /orders` on order-service. The order is validated and priced from local merchant and menu
   copies. The same idempotency key returns the same order.
2. The merchant accepts and prepares it through path-scoped commands. Each change is written with its event in one
   transaction (the Spring Modulith event publication registry is the outbox, ADR-0006) and relayed to `order-events`.
3. On `OrderReady`, dispatch-service picks the nearest available courier from the Redis geo index and makes an offer.
   A decline or a timeout reassigns the order. It publishes `CourierAssigned` or `CourierUnassigned` to `courier-events`.
4. The courier picks up and delivers. Positions go to `courier-locations`.
5. order-service consumes those events, updates the order, and pushes `STATUS` and `LOCATION` messages to STOMP
   subscribers of `/topic/orders/{id}`.

Every consumer is idempotent (a `processed_events` table) and retries before sending a message to a `.DLT` topic. Replay
a dead letter with `ops/kafka/replay-dlt.sh order-events`.

## Design decisions

Architecture decision records live in `docs/adr/`:

- [0001 Modular monolith first, split into services later](docs/adr/0001-modular-monolith-first.md)
- [0002 Flyway owns the schema; JPA for CRUD, hand-written SQL for the rest](docs/adr/0002-flyway-owns-schema-hybrid-jpa.md)
- [0003 Foreign keys across modules until the service split](docs/adr/0003-foreign-keys-across-modules-until-split.md)
- [0004 Price snapshot on each order line](docs/adr/0004-price-snapshot-on-order-lines.md)
- [0005 Path-scoped command endpoints for order status](docs/adr/0005-path-scoped-order-commands.md)
- [0006 Spring Modulith's event publication registry is the outbox](docs/adr/0006-modulith-registry-as-outbox.md)
- [0007 Service split: a database per service and local merchant and menu copies](docs/adr/0007-service-split-local-menu-copy.md)
- [0008 Shared contracts package](docs/adr/0008-shared-contracts-package.md)
- [0009 Web frontend: served same-origin behind nginx](docs/adr/0009-web-frontend-same-origin-proxy.md)

Domain terms are in [GLOSSARY.md](GLOSSARY.md), the coding rules in [CODING_STANDARDS.md](CODING_STANDARDS.md), and the
scope and milestones in [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) and [docs/PLAN.md](docs/PLAN.md).

## Testing

- **Unit tests** (`*Test`) need no Docker: `./gradlew test`.
- **Integration tests** (`*IT`) use Testcontainers (real Postgres, Redis and Kafka), so Docker must be running:
  `./gradlew integrationTest`, or one service with `./gradlew :services:order:integrationTest`.
- `./gradlew build` runs formatting (Spotless), static checks (Error Prone, NullAway), the unit tests and the integration
  tests. Each service also has a Spring Modulith test that verifies its module boundaries.
- `ops/smoke/full-flow.sh` places 5 orders through the real services and exits 0 once all are delivered.
  `ops/smoke/full-flow.sh --compose` runs it inside Compose, as CI does. If it reuses a state file from an earlier run
  and that file is stale (after `docker compose down -v`), it retries for 20 s before it fails.

Run one Gradle build at a time on a small machine, and `./gradlew --stop` when done.

### Web app tests and CI time

The web app has Vitest tests (pure logic, plus screens rendered with React Testing Library, a mock API and a fake STOMP
client) and Playwright tests that drive a real browser against the Compose stack through nginx. The tests never load
map tiles. The test numbers and the `web` job time were read from CI run
[46264396783](https://github.com/Danie1Le/Dropoff/actions/runs/46264396783) on 2026-11-29 (commit `8cad78d`, the
web app as of `ac5ced5`). The total CI times are from push runs on `main`, which include the `publish` job (about 50 s),
so they compare with each other: run [46262293707](https://github.com/Danie1Le/Dropoff/actions/runs/46262293707) (commit
`ac5ced5`), run [46171490485](https://github.com/Danie1Le/Dropoff/actions/runs/46171490485) (commit `450cbf1`, the app
as of M9) and run [43644147517](https://github.com/Danie1Le/Dropoff/actions/runs/43644147517) (commit `52fc85f`, before
the app):

| Measure | Value | Source |
|---|---|---|
| Unit and screen tests | 358 tests in 27 files (225 in 17 screen and component files, 133 in 10 logic files), 16.2 s | `npm test`, job `web` of run 46264396783 (the split is from `vitest --reporter=json` on the same commit) |
| End-to-end tests | 13 tests, 19.8 s of test time (the CI step is 31 s with the browser setup) | `npm run e2e`, job `build` of run 46264396783 |
| `web` job | 42 s | job `web` of run 46264396783 |
| Total CI time (first job start to last job end) | 595 s (9 min 55 s) now; at M9, 542 s (9 min 2 s) with the web app and 576 s (9 min 36 s) before it | job timestamps of runs 46262293707, 46171490485 and 43644147517 |

Since these measurements, the `web` job also builds the live demo and runs its Playwright smoke test, so its time
above is from before that. The `web` job runs in parallel with `build`, so it adds nothing to the total. CI did not get faster with M10: the total
is 53 s longer than at M9 (595 s against 542 s), and 19 s longer than before the web app. The `build` job is 51 s longer
(542 s against 491 s). Most of that is in the Gradle steps, which are 28 s longer (format, static checks and unit tests
95 s against 80 s, integration tests 123 s against 108 s, setup 5 s against 7 s) although M10 changes no Java code, so
that part is runner variation. The rest is 11 s more to build the images (51 s against 40 s), 4 s in the Compose smoke
test (176 s against 172 s) and 6 s in the end-to-end step (33 s against 27 s), which now runs 13 tests instead of 9.

At M9 the web app added 56 s of steps to the
`build` job: 27 s of end-to-end tests, 11 s to set up Node, install the web dependencies and restore the browser cache,
10 s to check the app through nginx, and 8 s to check that a bad map tile URL fails the build. The total still came out
34 s shorter, because the other steps ran about 94 s faster on the later run even though the Java code is almost the
same. The Gradle steps account for 76 s of that (format, static checks and unit tests 80 s against 124 s, integration
tests 108 s against 137 s, Gradle setup 7 s against 10 s), and the Compose smoke test (172 s against 182 s) and the
image steps account for the rest. Runner speed varies that much between runs, so the web app costs 56 s, and the 34 s
drop is run-to-run variation, not a speed-up.

### Web app speed and size

Measured on 2026-11-29 on one machine, against the Compose stack on Docker Desktop, at commit `ac5ced5` (the web image
built from that commit, the services from the `main` images). These are lab numbers from a local stack, not from a hosted site:

| Measure | Value | How |
|---|---|---|
| Status change to screen | 67 ms median, 177 ms p95, 242 ms max, over 150 status changes | A Playwright script opened the tracking page of each of 50 orders, then sent Accept, Start preparing and Ready from inside the page. Each sample is the time from sending the request to the timeline marking the new step as current, both read with `performance.now()`. In 148 of the 150 the step was on screen before the HTTP answer arrived, so the live message adds no wait of its own. |
| First load, compressed | 176 kB on the wire for the merchant list (115 kB app JavaScript, 43 kB Leaflet, 14 kB CSS, the HTML, the runtime chunk and the first page of merchants) | Chromium with an empty cache, map tiles blocked, bytes received per request from the DevTools protocol; nginx serves the text files gzipped |
| JavaScript and CSS, gzipped | 159 kB of JavaScript (116 kB app, 43 kB Leaflet) and 13 kB of CSS; 520 kB of JavaScript before compression | `vite build` output |
| Lighthouse, merchant list (`/`) | Performance 97, accessibility 100, best practices 100, SEO 82 | Lighthouse 12.8.2, mobile defaults (its simulated throttling, not a real slow network), against the local stack on one machine, median of 3 runs (the three runs agreed on every score), map tiles blocked |
| Lighthouse, tracking page (`/orders/{id}`) | Performance 96, accessibility 100, best practices 100, SEO 82 | The same, on an order waiting for its merchant (performance 96, 96 and 97) |

`ops/perf/status-latency.sh` measures the status change to screen again: 50 orders, 3 changes each, on a stack of its own
that it removes afterwards (`--duration 60s` for a short trial, `--help` for what it needs). It was written after the
measurement above and has not had a full run yet, so the table keeps the numbers of 2026-11-29.

SEO loses points for two things a local demo does not need: the page has no meta description, and `/robots.txt` is
answered by the app's own page, because nginx sends every unknown path to the app for client-side routing.

## Performance

The k6 scripts are in `ops/k6/`. The [performance write-up](docs/perf/README.md#summary) covers the setup, the
baseline, each change with its `EXPLAIN` output, and the numbers after, with a summary table at the top.

With a wider index and a deferred join, deep order-history pages now read 99 buffers per query instead of 2,123
(-95%), and the query's mean time fell 77%. End-to-end latency was already well under the 300 ms threshold, so the
gains show up in database time rather than in the endpoint percentiles.

A [crash test](docs/perf/crash-test.md) placed 10 orders a second for 10 minutes while killing order-service,
dispatch-service, merchant-service and the Kafka broker 20 times in rotation. Of the 11,029 Kafka events it produced,
none were lost and none were applied twice; one redelivery after a restart was skipped by the consumer.
`ops/perf/crash-test.sh` runs such a test again ([how](docs/perf/crash-test.md#run-it-again)).

Run a script with:

```bash
docker compose --profile demo --profile load run --rm k6 run browse.js
```

## Monitoring

Prometheus scrapes `/actuator/prometheus` on all three services every 15 s. Grafana at http://localhost:3000 opens on a
provisioned dashboard (orders per minute, latency, errors, dispatch time, offer outcomes, waiting orders, couriers by
status, consumer lag and dead letters). Its alert rules show only in the Grafana UI.

![Grafana overview](docs/media/grafana-overview.png)

## Known gaps

- **No authentication or authorization.** Every endpoint is open, and the services trust their callers. Grafana also
  allows anonymous Viewer access on port 3000.
- **No payments.** Each order records its prices, but nothing is charged.
- **Run one order-service instance.** Its STOMP broker lives in memory, and `courier-locations` is read by a single
  consumer group, so a second instance would miss messages. Scaling out needs a consumer group per instance and a
  shared broker relay.
- **The simulator cannot resume deliveries on a second `run`.** Reset the databases (`docker compose down -v`) and delete
  `.simulator/state.json` first.
- **The web app has no login.** A customer is a name and an address kept in the browser's local storage. The map tiles
  come from OpenStreetMap, so the map needs an internet connection.
- **Local only.** One Kafka broker, one Postgres, no hosted deploy.

## License

MIT, see [LICENSE](LICENSE).
