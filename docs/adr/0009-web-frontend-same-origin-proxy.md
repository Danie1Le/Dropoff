# Web frontend: served same-origin behind nginx, with service-prefixed API paths

The React frontend in `web/` is built into static files and served by an nginx container (Compose profile `demo`, `127.0.0.1:8080`), which also proxies the APIs, so the browser only ever talks to one origin. The services stay unchanged: no CORS configuration, no allowed origins on `/ws`, and `StompClientGuard` is not loosened. The proxy paths name the service and the proxy strips that name: `/api/merchant/v1/…` goes to `merchant:8081/api/v1/…`, `/api/order/v1/…` to `order:8082/api/v1/…`, `/api/dispatch/v1/…` to `dispatch:8083/api/v1/…`, and `/ws` to `order:8082/ws` with the WebSocket upgrade. Vite's dev server proxies the same paths to the services on localhost, so the app uses one set of URLs everywhere.

## Considered Options

- **CORS in each service.** Rejected: three services to configure and test, plus allowed origins on the STOMP endpoint, all to serve one local app.
- **Proxying the plain `/api/v1/…` paths and routing by path pattern.** Rejected: since the service split (ADR-0007) a path prefix does not identify one service. `/merchants/{id}/orders` belongs to order-service but `/merchants/{id}/menu` to merchant-service, and `/couriers/{id}/orders/…` belongs to order-service while the rest of `/couriers` is dispatch-service. The rules would be fragile regexes that break whenever an endpoint is added.
- **Caddy instead of nginx.** Rejected: its automatic TLS adds nothing on localhost, and nginx is the more common choice.

## Consequences

The services still publish their own ports on `127.0.0.1` for Swagger, curl and the smoke test, so the proxy is an extra way in, not the only one. Adding an endpoint needs no proxy change.
