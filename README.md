# E-commerce Microservices (Observability Lab)

Minimal Node.js + Express microservices for e-commerce, intended for observability experiments.

## Architecture

```
┌─────────────┐     ┌─────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Frontend   │────▶│ API Gateway │────▶│ Product Service  │     │ Checkout Service│
│  :4000      │     │  :3001      │     │  :3002           │     │  :3003          │
└─────────────┘     └──────┬──────┘     └──────────────────┘     └────────┬────────┘
                           │                                              │
                           └──────────────────────────────────────────────┘
```

- **frontend** – Serves the product list page and checkout button; calls the API gateway from the browser.
- **api-gateway** – Proxies `/api/products` to product-service and `/api/orders` to checkout-service.
- **product-service** – Returns a list of products (`GET /products`).
- **checkout-service** – SQLite DB for orders and session-based carts. Creates an order (`POST /orders`), cart (`GET/POST /cart`), and can simulate success or failure for testing.

Each service writes **structured application logs to stdout** (ISO timestamp, `[service]` name, event + JSON context): HTTP access lines (`http_request`), startup (`server_listening`), catalog/cart/checkout events, and proxy/upstream errors. Use `docker compose logs -f <service>` or your cluster log stack to tail them. This is separate from OpenTelemetry `OTEL_DIAG_DEBUG` diagnostics.

## Folder structure

```
obsv-ecomerce/
├── frontend/           # Static UI + Express server
│   ├── public/
│   │   └── index.html
│   ├── server.js
│   ├── package.json
│   └── Dockerfile
├── api-gateway/        # Reverse proxy to backend services
│   ├── server.js
│   ├── package.json
│   └── Dockerfile
├── product-service/    # Product catalog API
│   ├── server.js
│   ├── package.json
│   └── Dockerfile
├── checkout-service/  # Order creation API
│   ├── server.js
│   ├── package.json
│   └── Dockerfile
├── docker-compose.yml
└── README.md
```

## Run with Docker (recommended)

Prerequisites: Docker and Docker Compose.

```bash
# From the project root
docker compose up --build
```

- **Frontend:** http://localhost:4000  
- **API Gateway:** http://localhost:3001  

Open http://localhost:4000 in a browser: you should see the product list and a **Checkout** button that creates an order via the gateway.

Stop with `Ctrl+C` or:

```bash
docker compose down
```

## Sending traces and metrics to an OTel collector (e.g. LGTM on k8s)

The app is instrumented with **OpenTelemetry** and exports via **OTLP HTTP**:

- **Traces:** `/v1/traces` is appended if you omit it from the traces endpoint.
- **Metrics:** `/v1/metrics` is appended if you omit it from the metrics endpoint.

**Custom application metrics** (prefix `ecommerce.`) are defined in each service’s `app-metrics.js` and recorded from Express handlers/middleware:

| Service | Metrics |
|---------|---------|
| `frontend` | `ecommerce.frontend.http.requests`, `ecommerce.frontend.http.duration_ms` |
| `api-gateway` | `ecommerce.gateway.proxy.requests`, `ecommerce.gateway.proxy.duration_ms` |
| `product-service` | `ecommerce.products.list.requests` |
| `checkout-service` | `ecommerce.checkout.cart.reads`, `ecommerce.checkout.cart.writes`, `ecommerce.checkout.cart.line_items`, `ecommerce.checkout.orders.outcomes` |

Environment variables:

- `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` — traces only (or use `OTEL_EXPORTER_OTLP_ENDPOINT` for both traces and metrics base URL).
- `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` — metrics; defaults to the same value as `OTEL_EXPORTER_OTLP_ENDPOINT` when set.
- `OTEL_METRIC_EXPORT_INTERVAL_MS` — optional export interval for the periodic metric reader (default `10000`).

1. **Expose the collector’s OTLP HTTP port on your host**  
   If the collector is in the cluster, port-forward the service’s OTLP HTTP port (often **4318** in the pod) to a port on your machine. This repo’s Compose default expects **30318** on the host:
   ```bash
   kubectl port-forward -n <namespace> svc/<otel-collector> 30318:4318
   ```
   Your collector config must enable the OTLP **HTTP** receiver on that port (not only gRPC on 4317).

2. **Docker Compose default**  
   `docker-compose.yml` defaults to **`http://host.docker.internal:30318`** so containers send traces to **your machine** (where port-forward listens). Using `http://localhost:30318` inside a container would target the **container**, not the host — traces would never reach the collector.  
   `extra_hosts` maps `host.docker.internal` on Linux (Docker 20.10+).  
   If you run services **without** Docker on the same host as the collector, use:
   ```bash
   export OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://localhost:30318
   export OTEL_EXPORTER_OTLP_METRICS_ENDPOINT=http://localhost:30318
   ```

3. **Confirm in logs**  
   On startup each service logs a line like: `[otel] <service-name>: OTLP HTTP → traces=http://…/v1/traces metrics=http://…/v1/metrics`. If you don’t see this, the SDK didn’t start (no traces **and** no metrics endpoint configured).

4. **Use the app**  
   Browse and checkout as usual. Traces should show up in your backend (e.g. Tempo). Service names: `frontend`, `api-gateway`, `product-service`, `checkout-service`.

5. **Troubleshooting**  
   - **Nothing in Tempo:** Check port-forward is active (host **30318** → collector OTLP HTTP), collector has `otlp` HTTP enabled, and logs show the `[otel] … OTLP HTTP →` line.  
   - **Export errors:** Run with `OTEL_LOG_LEVEL=debug` on a service (add to `environment` in compose) for verbose OTel logs.

6. **Disable export**  
   In `docker-compose.yml`, set both `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` to empty defaults (or unset them). With no traces **and** no metrics endpoint, `instrument.js` skips starting the SDK.

## Run locally (without Docker)

1. Install Node.js (v18+).

2. Install dependencies and start each service in its own terminal:

```bash
# Terminal 1 – Product service
cd product-service && npm install && node server.js

# Terminal 2 – Checkout service
cd checkout-service && npm install && node server.js

# Terminal 3 – API gateway
cd api-gateway && npm install && node server.js

# Terminal 4 – Frontend
cd frontend && npm install && GATEWAY_URL=http://localhost:3001 node server.js
```

3. Open http://localhost:4000 and use the product list and Checkout button as above.

## Checkout simulation (for observability testing)

Checkout can be forced to **succeed** or **fail** so you can test dashboards, alerts, and traces.

- **From the UI:** On the Cart page, use the **Simulate** dropdown (Success / Failure) before clicking **Proceed to checkout**.
- **From the API:** Send header `X-Simulate-Outcome: success` or `X-Simulate-Outcome: fail`, or query param `?simulate=success` or `?simulate=fail` on `POST /api/orders`.
- **Random failure rate:** Set env `CHECKOUT_FAIL_RATE=0.3` (0–1) on the checkout-service to fail that fraction of requests randomly (useful for chaos testing).

Successful checkouts create an order and persist it; failed checkouts return `500` with a JSON error body and do not persist.

## Database and sessions

**SQLite** (in checkout-service) stores:

- **orders** – id, session_id, items, status, created_at  
- **carts** – session_id, items, updated_at  

DB path: `data/shop.db` (overridable with `DB_PATH`). In Docker, `checkout-data` volume persists it.

**Sessions:** Each browser gets a unique session via cookie `obsv_sid`. Cart is stored per session and **persists on reload**; orders are tagged with `session_id` for observability.

- **List recent orders:** `GET /api/orders?limit=20` (via gateway) or `GET /orders?limit=20` (checkout-service directly).  
- **Cart:** `GET /api/cart` (load), `POST /api/cart` (save). Cookie is sent automatically with `credentials: 'include'`.  
- **See full DB (orders + carts):** `GET /api/debug` — returns JSON with all orders and all carts (handy for observability).

### Viewing the database

- **In the browser or with curl:** Open or request the debug endpoint (gateway must be reachable):
  ```bashhttp://l
  curl ocalhost:3001/api/debug
  ```
  Or via the frontend origin: `http://localhost:4000/api/debug`. Response is JSON: `{ "orders": [...], "carts": [...] }`.

- **Orders only:** `curl http://localhost:3001/api/orders` (or `/api/orders?limit=50`).

- **SQLite CLI (when the DB file is on disk):** If you run checkout-service locally, the DB is at `checkout-service/data/shop.db`. Then:
  ```bash
  sqlite3 checkout-service/data/shop.db
  .tables
  SELECT * FROM orders;
  SELECT * FROM carts;
  ```
  With Docker, the DB is inside the volume; use the `/api/debug` endpoint above, or run:  
  `docker compose exec checkout-service node -e "const d=require('better-sqlite3')('/app/data/shop.db'); console.log(JSON.stringify({orders:d.prepare('SELECT * FROM orders').all(),carts:d.prepare('SELECT * FROM carts').all()},null,2))"`

## API summary

| Service        | Method | Path       | Description        |
|----------------|--------|------------|--------------------|
| API Gateway    | GET    | /api/products | Proxies to product-service |
| API Gateway    | GET    | /api/orders   | Proxies to checkout-service (list orders) |
| API Gateway    | POST   | /api/orders   | Proxies to checkout-service (create order) |
| API Gateway    | GET    | /api/cart     | Proxies to checkout-service (get cart for session) |
| API Gateway    | POST   | /api/cart     | Proxies to checkout-service (save cart; body: `{ "items": [...] }`) |
| Product        | GET    | /products     | Returns product list       |
| Checkout       | GET    | /orders       | List recent orders (query: `limit`) |
| Checkout       | POST   | /orders       | Create order. Body: `{ "items": [...] }`. Optional: `X-Simulate-Outcome: success|fail`. |
| Checkout       | GET    | /cart         | Get cart for current session (cookie `obsv_sid`) |
| Checkout       | POST   | /cart         | Save cart for current session |

All services expose `GET /health` for liveness checks.
