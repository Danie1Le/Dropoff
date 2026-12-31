# Dropoff: project overview

> A real-time order and courier dispatch backend built with Java, Spring Boot, PostgreSQL, Redis, and Kafka.

## Summary

Dropoff is a backend for a three-sided delivery marketplace: customers place orders, merchants prepare them, and couriers deliver them. It starts as a modular monolith (one Spring Boot app) and splits into a small set of services that communicate through REST APIs and events, with real-time dispatch and live order tracking. A React web app, served by nginx, lets a customer order and watch the courier move on a map.

The goal is a portfolio project that shows production-style backend engineering:

- clean, tested code
- SQL data modeling
- service-oriented architecture
- event-driven design
- real-time features
- CI/CD and monitoring
- measured performance improvements

Everything runs locally with Docker Compose at no cost.

### Target roles

Entry-level backend and software engineering roles at delivery and marketplace companies (DoorDash, Uber, Instacart), fintech, big tech, and any Java/Spring shop.

---

## Features

### Core (MVP)

- **Merchants and menus:** create merchants, menus, and items, and toggle item availability.
- **Orders:** customers place orders, and each order moves through a status lifecycle: `PLACED → ACCEPTED → PREPARING → READY → PICKED_UP → DELIVERED` (or `CANCELLED`).
- **Couriers:** register couriers, set their status (Offline, Available, Busy), and update their location.
- **Dispatch:** pick the nearest available courier for a ready order using Redis geo queries.
- **REST APIs:** documented with OpenAPI/Swagger.
- **Validation and error handling:** consistent error responses and input validation.

### Stand-out features

- **Event-driven flow:** services publish and consume Kafka events such as `OrderPlaced`, `OrderReady`, `CourierAssigned`, and `OrderDelivered`.
- **Live tracking:** WebSocket updates for order status and courier location, shown on a map in the web app.
- **Idempotency:** retry-safe order creation using idempotency keys.
- **Failure handling:** reassign an order if its offer is declined or goes unanswered, or its courier goes offline before pickup, and retry consumers with a dead-letter topic.
- **Load testing:** k6 scripts that simulate high order volume, with results in the README.
- **Performance writeup:** before-and-after measurements of an optimization such as an index, a cache, or batching.
- **Monitoring:** Prometheus metrics and a Grafana dashboard for request latency, orders per minute, and dispatch time.

### Stretch goals

- [ ] ETA estimation based on distance and merchant prep time.
- [ ] Batching multiple orders for one courier.
- [ ] Surge or dynamic delivery fee.
- [ ] One service rewritten in Kotlin.
- [x] A simple frontend map view (React and Leaflet): the web app in `web/`, built in M9 and redesigned in M10 to follow Apple's Human Interface Guidelines.
- [ ] A free hosted deploy of the services, either on an Oracle Always Free VM via GitHub Actions or on the Render free tier.

---

## Architecture

```
                 ┌──────────────┐
  Client ──REST──▶ Order Service │──┐
     ▲           └──────┬───────┘  │
     │ WebSocket        │ SQL      │ Kafka events
     │           ┌──────▼───────┐  │
     │           │  PostgreSQL  │  │
     │           └──────────────┘  ▼
     │           ┌──────────────┐   ┌──────────────────┐
     └───────────│   Dispatch   │◀──│      Kafka       │
                 │   Service    │──▶│ (order/courier   │
                 └──────┬───────┘   │     topics)      │
                        │ GEO       └────────▲─────────┘
                 ┌──────▼───────┐            │
                 │    Redis     │   ┌────────┴─────────┐
                 └──────────────┘   │ Merchant Service │
                                    └──────────────────┘

        Prometheus ──scrapes──▶ all services ──▶ Grafana
```

The web app reaches the services through nginx, from one origin (`docs/adr/0009-web-frontend-same-origin-proxy.md`):

```
  Browser ──HTTP / WebSocket──▶ nginx :8080 ──┬──▶ merchant-service   /api/merchant/v1
  (React + Leaflet)             (serves the   ├──▶ order-service      /api/order/v1, /ws
                                 built app)   └──▶ dispatch-service   /api/dispatch/v1
```

### Services

| Service | Responsibility | Storage |
|---|---|---|
| merchant-service | Merchants, menus, items, availability | PostgreSQL |
| order-service | Order creation, status lifecycle, idempotency, WebSocket updates | PostgreSQL |
| dispatch-service | Courier status and location, dispatch to the nearest available courier, reassignment | Redis (geo) and PostgreSQL |
| web (nginx) | Serves the React app in `web/` and proxies the three APIs and `/ws` from one origin | none |

> Decision: start as a single Spring Boot app with clear packages per domain, then split it into services once the core works (see `docs/adr/0001-modular-monolith-first.md`).

---

## Tech stack

| Layer | Technology |
|---|---|
| Language | Java 21 (optional: Kotlin for one service) |
| Framework | Spring Boot 4 (Web MVC, Data JPA, Validation, Actuator, WebSocket/STOMP) + Spring Modulith (module boundary checks) |
| Build | Gradle (Kotlin DSL) |
| Database | PostgreSQL, with Flyway for migrations |
| Cache / Geo | Redis (`GEOADD` / `GEOSEARCH`) |
| Messaging | Kafka in KRaft mode (Spring in-app events until the service split) |
| API docs | springdoc-openapi (Swagger UI) |
| Web app | React, TypeScript, Vite, Tailwind, React Router, TanStack Query, Leaflet, STOMP over WebSocket, served by nginx |
| Testing | JUnit 5, Mockito, Testcontainers 2; Vitest, React Testing Library, MSW and Playwright for the web app |
| Load testing | k6 |
| Containers | Docker and Docker Compose |
| CI/CD | GitHub Actions (test, build, publish images to GHCR) |
| Monitoring | Micrometer, Prometheus, and Grafana |
| Tools | IntelliJ IDEA Community, Postman/Bruno, Git |

Cost: $0. Everything is open source and runs locally.

---

## Data model (rough)

```
merchants(id, name, address, lat, lng, is_open)
menu_items(id, merchant_id, name, price_cents, is_available)
customers(id, name, address, lat, lng)
couriers(id, name, status, last_lat, last_lng, updated_at)
orders(id, customer_id, merchant_id, courier_id, status, total_cents,
       delivery_address, delivery_lat, delivery_lng,
       idempotency_key UNIQUE, request_hash, created_at, updated_at)
order_lines(id, order_id, menu_item_id, quantity, price_cents)
order_events(id, order_id, from_status, to_status, actor, created_at)
offers(id, order_id, courier_id, status, offered_at, expires_at, responded_at)
dispatch_orders(order_id, merchant_name, merchant_address, pickup_lat, pickup_lng,
       delivery_address, delivery_lat, delivery_lng, ready_at, courier_id, status)
processed_events(consumer_group, event_id, processed_at)   -- PK (consumer_group, event_id)
event_publication(id, listener_id, event_type, serialized_event,
       publication_date, completion_date)   -- Spring Modulith outbox
merchant_copies(merchant_id, name, address, open, lat, lng)           -- order-service, from M5
menu_item_copies(menu_item_id, merchant_id, name, price_cents, available)  -- order-service, from M5
```

---

## API sketch

```
POST   /merchants                       create merchant
POST   /merchants/{id}/menu-items       add menu item
GET    /merchants/{id}/menu             get menu

POST   /orders            (Idempotency-Key header)   place order
GET    /orders/{id}                     get order + status
POST   /merchants/{id}/orders/{orderId}/accept   merchant step (also start-preparing, ready, cancel)
POST   /couriers/{id}/orders/{orderId}/pick-up   assigned courier step (also deliver)
POST   /customers/{id}/orders/{orderId}/cancel   customer cancels

POST   /couriers                        register courier
PATCH  /couriers/{id}/status            available / offline
PUT    /couriers/{id}/location          update location (any status; GEOADD only while AVAILABLE)
GET    /couriers/{id}/offers/current    open offer (204 if none)
GET    /couriers/{id}/deliveries/current    accepted order until it is delivered (204 if none)
POST   /couriers/{id}/offers/{offerId}/accept    accept within 30 s
POST   /couriers/{id}/offers/{offerId}/decline   decline

WS     /ws  (STOMP)  SUBSCRIBE /topic/orders/{id}   live order + courier updates
```

---

## TODO

Everything planned for M0 to M10 is built. `docs/PLAN.md` says what M11 added and what is still open.

### Foundation
- [x] Gradle and Spring Boot project setup
- [x] Docker Compose with Postgres and Redis
- [x] Flyway migrations for the schema
- [x] Merchant and menu CRUD
- [x] Order creation and status lifecycle
- [x] Unit tests for services and status transitions
- [x] GitHub Actions workflow to build and test on every pull request and every push to `main`

### Dispatch
- [x] Courier registration, status, and location endpoints
- [x] Redis geo index for available couriers
- [x] Dispatch to the nearest available courier when an order is `READY`
- [x] Reassignment when an offer is declined or goes unanswered, or the courier goes offline before pickup
- [x] Integration tests with Testcontainers

### Events and real-time
- [x] Add Kafka to Docker Compose
- [x] Publish and consume order and courier events
- [x] Retries and a dead-letter topic
- [x] Idempotency keys on order creation
- [x] WebSocket live tracking

### Ops
- [x] Dockerfiles for each service
- [x] CI builds and publishes images to GitHub Container Registry
- [x] Actuator, Micrometer, and Prometheus metrics
- [x] Grafana dashboard (provisioned in Compose)

### Performance
- [x] k6 load test scripts
- [x] Baseline measurements (throughput, p95 latency)
- [x] One or two optimizations, measured before and after
- [x] Write up the results in the README

### Polish
- [x] README with architecture diagram, setup steps, and screenshots
- [x] Swagger docs
- [x] Short demo video or GIF
- [ ] Optional: a free hosted deploy of the services (the live demo on GitHub Pages runs simulated services in the browser)
