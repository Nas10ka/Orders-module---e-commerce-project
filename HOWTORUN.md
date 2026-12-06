# How to run locally

## Quick start with `run-local.sh`

The launcher is named `run-local.sh` (not `run-local.hs`). It starts the complete application in Docker: MongoDB, the API, the background worker, and the React frontend.

1. Install Docker with Docker Compose v2 or newer. Docker Desktop includes both.
2. Start Docker and wait until its engine is ready.
3. Open a terminal in the repository root, where `compose.yaml` and `run-local.sh` are located.
4. Run:

   ```sh
   ./run-local.sh
   ```

   If your checkout does not preserve the executable permission, use:

   ```sh
   sh run-local.sh
   ```

5. Wait for the launcher to print `Orders is ready: http://localhost:5173`.
6. Open **http://localhost:5173** in your browser.
7. Enter `alex@example.test` in **Sample customer email** and click **Select customer**, or click its sample customer shortcut.

The first startup needs internet access to download images, locked npm dependencies, and Chromium used by the test image. Host Node.js and npm are not required. Leave local ports **3000** and **5173** available.

The launcher builds the application images, starts MongoDB, initializes its replica set and sample records, and waits for the API, worker, and frontend to become healthy. Re-running it preserves existing orders, stock changes, and other saved data. It also works from another directory when invoked through its absolute path.

## Full manual startup, step by step

These commands perform the same startup without the launcher. Run every command from the repository root.

### 1. Verify Docker is ready

```sh
docker --version
docker compose version
docker info
```

If `docker info` fails, start Docker or check access to its engine before continuing.

### 2. Build the application images

```sh
docker compose build init api worker web
```

The Dockerfile installs dependencies with `npm ci`, installs the Playwright browser, and builds the API and frontend. No separate host dependency installation is needed.

### 3. Start MongoDB

```sh
docker compose up -d --wait mongo
```

MongoDB runs with replica-set support because order operations use transactions. Its data lives in the persistent `orders-data` volume. Compose keeps the database endpoint private to its network.

### 4. Initialize the database and sample data

```sh
docker compose run --rm init
```

Wait for `Replica set, indexes and insert-only fixtures ready.` This creates the `rs0` replica set, indexes, and missing sample records. Initialization can be repeated safely; it does not reset existing records.

### 5. Start the API, worker, and frontend

```sh
docker compose up -d --wait api worker web
```

The worker handles unpaid-order expiry and confirmation delivery. Keep it running alongside the API and frontend.

### 6. Verify startup

```sh
docker compose ps
```

The `mongo`, `api`, `worker`, and `web` services should be running and healthy. The one-off `init` container exits after successful initialization.

If `curl` is available, check API readiness:

```sh
curl -fsS http://localhost:3000/api/health
```

Open these local endpoints:

| Endpoint | Address |
| --- | --- |
| Frontend | http://localhost:5173 |
| API base URL | http://localhost:3000/api |
| API readiness | http://localhost:3000/api/health |

The frontend proxies `/api` requests to the API container. Both published application ports bind to loopback.

### 7. Try the application

1. Select a sample customer:
   - `alex@example.test`: GB delivery, GBP prices.
   - `bea@example.test`: IE delivery, GBP prices.
   - `cara@example.test`: IE delivery, EUR prices.
   - `empty@example.test`: GB delivery, GBP prices, initially empty order history.
2. Add quantities in **Catalogue** and open **Checkout**.
3. Optionally enter `FURN10` for an eligible customer's furniture discount.
4. Click **Review order**, inspect the totals, then click **Place order**.
5. Use **Simulate successful payment** before the ten-minute payment deadline.
6. Open **Order history** to find the saved order. Its detail page offers **Refund full amount** after payment.
7. Open **Mailbox** to inspect simulated confirmation receipts after the worker delivers them.

Payments, refunds, and email delivery are local simulations. No real money is transferred or external email sent. Fixtures are inserted only when missing, so stock and order history reflect previous local use.

## Configuration

Default Compose startup works without creating a `.env` file. See [.env.example](.env.example) for documented defaults.

- Compose supplies `MONGODB_URI=mongodb://mongo:27017/orders?replicaSet=rs0` to database clients.
- Compose sets `API_PROXY=http://api:3000` for the frontend.
- `MAILBOX_MODE` defaults to `deliver`. If it was set to `paused`, restore delivery with:

  ```sh
  MAILBOX_MODE=deliver docker compose up -d --no-deps --force-recreate --wait worker
  ```

The hostname `mongo` is internal to Compose; copying its URI into a host Node.js process does not expose the database to that process.

## Stop, restart, and apply changes

Stop the application while preserving its database:

```sh
docker compose down
```

Start it again, or rebuild after changing source files:

```sh
./run-local.sh
```

Compose copies source files into images during the build, so rebuild to apply host source changes. Restarting a container alone does not rebuild its image.

**Data deletion:** `docker compose down -v` also deletes the project's named database volume and all its local records. Use it only when you intentionally want a clean database. Run the launcher afterward to initialize fresh sample data.

## Troubleshooting

- **Docker is missing or not running:** install/start Docker, then retry `docker info` and the launcher.
- **Permission denied when running the launcher:** use `sh run-local.sh`.
- **Port already allocated:** stop the process using port 3000 or 5173, then rerun the launcher.
- **Image build or downloads fail:** check network access and Docker disk space, then rerun the launcher.
- **Startup fails or a service is unhealthy:** inspect service status and logs:

  ```sh
  docker compose ps -a
  docker compose logs --tail=50
  docker compose logs --tail=100 api worker web mongo
  ```

- **Missing sample records or initialization failed:** run `docker compose run --rm init`, then `docker compose up -d --wait api worker web`.
- **Confirmation has not arrived:** verify the worker is healthy and `MAILBOX_MODE` is `deliver`. Delivery retries automatically after recovery.

For architecture, configuration details, API examples, and test commands, see [README.md](README.md).
