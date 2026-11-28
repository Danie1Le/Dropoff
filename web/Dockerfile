# The web app image (M9-1, ADR-0009): the built static files behind nginx, which also proxies the services.
#   docker build -t ghcr.io/danie1le/dropoff-web:local web
# `docker compose --profile demo build` does the same, with the name and context from compose.yaml.

# Stage 1 builds the app. Keep the Node version the same as web/.nvmrc.
FROM node:22.17.1-alpine3.22 AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# Stage 2 serves it. The unprivileged nginx image runs as a non-root user and listens on 8080.
FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24
# Links the package on GHCR to this repository, as for the service images (M6-4).
LABEL org.opencontainers.image.source=https://github.com/Danie1Le/Dropoff
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/dist /usr/share/nginx/html
# Busybox wget ships with Alpine. Compose's `condition: service_healthy` and `--wait` use this check.
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=5 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
