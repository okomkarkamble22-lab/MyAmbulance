# MyAmbulance Socket.IO & Leaflet Live Tracking Implementation Report

Date: 2026-12-26  
Project: `MyAmbulance` (`backend/` + `frontend/`)

## 1. Existing Architecture Inspected

Prior to making changes, the full backend and frontend architecture was inspected:

- **Backend**:
  - Node.js / Express (`backend/src/server.js`, `backend/src/app.js`) using an existing Node `http.createServer(app)` instance and shared CORS config (`backend/src/config/cors.js`, using `CLIENT_URL`).
  - MongoDB with Mongoose models (`User`, `Driver`, `Ambulance`, `Booking`, `Hospital`, `Location`).
  - JWT authentication (`backend/src/middleware/authMiddleware.js`) supporting HttpOnly cookies (`myambulance_token`) and `Authorization: Bearer <token>`, verifying account `isActive` and `passwordChangedAt`.
  - Pre-existing partial Socket.IO files (`socket.js`, `realtimeEvents.js`, empty stubs for `trackingSocket.js` and `notificationSocket.js`).
  - REST tracking endpoints (`GET /api/tracking/bookings/:bookingId/location` and `POST /api/tracking/location`) and booking lifecycle endpoints (`backend/src/controllers/bookingController.js`, `backend/src/services/bookingService.js`).
  - Empty stub distance utility (`backend/src/utils/calculateDistance.js`).
  - Baseline tests: 14 suites, 110 tests passing.
- **Frontend**:
  - React 18 + Vite 6 + Tailwind CSS v4 + React Router v7 + Axios (`frontend/src/services/api.js` with `withCredentials: true`).
  - `AuthContext.jsx` managing HttpOnly cookie session state; `SocketContext.jsx` and `services/socket.js` (with a Socket.IO v4 `reconnect_attempt` listener bug on `socket` instead of `socket.io`).
  - Partial map components (`AmbulanceMap.jsx`, `LiveTrackingMap.jsx`) with missing Vite default marker icon fix, missing `ResizeObserver`, and viewport auto-fit loops on every render.
  - **Build blocker discovered**: `frontend/src/pages/admin/AdminDashboardPage.jsx` was missing from the repository (removed in commit `9ac4d16`), causing `vite build` to fail on the import in `AppRoutes.jsx`.

---

## 2. Socket.IO Backend Implementation

- `backend/src/server.js` — attaches Socket.IO to the existing HTTP server (`initializeSocket(server)`) without altering Express routes.
- `backend/src/sockets/socket.js` — initializes Socket.IO with shared `corsOptions` (`CLIENT_URL`, `credentials: true`), `allowEIO3: false`, `pingInterval: 25000`, `pingTimeout: 20000`, JWT handshake middleware, synchronous room metadata resolution, and handler registration.
- `backend/src/sockets/notificationSocket.js` — resolves verified driver/hospital room metadata during authentication (`resolveRoleRoomMetadata`) and joins role rooms synchronously (`joinRoleRooms`) so there are zero race conditions against immediate client emits or server broadcasts.
- `backend/src/sockets/trackingSocket.js` — implements `booking:join`, `booking:leave`, `admin:join`, and `driver:location:update` with full validation, DB authorization, atomic per-driver rate limiting, and snapshot delivery.
- `backend/src/sockets/realtimeEvents.js` — centralized event broadcasters (`emitBookingEvent`, `emitLocationEvent`, `emitStaleEvent`) wrapped in `try/catch` so broadcast errors never disrupt committed REST transactions. Fixed the duplicate `booking:status` double-emission bug when `event === 'status'`.
- `backend/src/controllers/trackingController.js` — broadcasts sanitized server-stored `result.location` after REST `POST /api/tracking/location` succeeds.
- `backend/src/services/trackingService.js` — enforces `LOCATION_REPORTING_STATUSES` (`ACCEPTED`, `ARRIVED`, `IN_PROGRESS`) for booking-linked location writes, generates server timestamps, and reads stale threshold from `environment.locationStaleAfterMs`.
- `backend/src/utils/constants.js` — added `LOCATION_REPORTING_STATUSES`.
- `backend/src/config/environment.js` — added `locationRateLimitMs` (default `1000`) and `locationStaleAfterMs` (default `60000`).

No MongoDB collections were reset and no existing records were modified or deleted.

---

## 3. Authentication Mechanism

Socket.IO reuses the exact existing JWT authentication strategy:

1. Reads token from `socket.handshake.auth.token`, `Authorization: Bearer <token>`, or the HttpOnly cookie (`AUTH_COOKIE_NAME`, default `myambulance_token`).
2. Rejects missing tokens (`Authentication required`).
3. Verifies signature and expiration using `environment.jwtSecret` (`jwt.verify`).
4. Validates `payload.sub` is a valid MongoDB `ObjectId`.
5. Loads the user from MongoDB and verifies `user.isActive === true`.
6. Rejects sessions issued before `user.passwordChangedAt`.
7. Attaches the verified `socket.user` (plus resolved `socket.driverId` / `socket.hospitalIds`) to the socket.
8. Rejects unauthorized connections with `error.data = { code: 'AUTHENTICATION_FAILED' }`.

---

## 4. Room Authorization Rules

All rooms are server-controlled; clients cannot join arbitrary rooms:

| Room | Who Joins | Authorization Rule |
|---|---|---|
| `user:{userId}` | Authenticated User | Joined automatically using verified `socket.user._id`. |
| `driver:{driverId}` | Authenticated `DRIVER` | Joined automatically only after MongoDB lookup for `Driver.findOne({ user: socket.user._id })`. |
| `hospital:{hospitalId}` | Authenticated `HOSPITAL` | Joined automatically for hospitals where `ownerUser === socket.user._id`. |
| `admin` | Authenticated `ADMIN` | Joined automatically on connect and guarded by role check on `admin:join`. |
| `booking:{bookingId}` | Authorized participant | Joined via `booking:join` only after DB verification: `ADMIN`, owning `PATIENT` (`booking.user`), assigned `DRIVER` (`booking.driver`), or owning `HOSPITAL` (operator ambulance hospital or `booking.destinationHospital`). |

---

## 5. Socket Event Contract

### Client → Server

| Event | Payload | Purpose |
|---|---|---|
| `booking:join` | `bookingId` (string), `ack` | Authorizes and joins `booking:{bookingId}`. Replies `{ ok, bookingId, location }` and emits `tracking:location` (plus `tracking:stale` if stale). |
| `booking:leave` | `bookingId` (string), `ack` | Validates ObjectId and leaves `booking:{bookingId}`. |
| `admin:join` | optional payload, `ack` | Joins `admin` room (strictly `ADMIN` role). |
| `driver:location:update` | `{ bookingId, ambulanceId, latitude, longitude, accuracy?, heading?, speed? }`, `ack` | Authenticates, validates, rate-limits, persists, and broadcasts a live GPS update. |

### Server → Client

| Event | Payload | Recipients |
|---|---|---|
| `booking:status` | `{ bookingId, bookingReference, status, updatedAt, event }` | `booking:{id}`, `user:{id}`, `driver:{id}`, `hospital:{id}`, `admin` (emitted once per transition). |
| `booking:created` | Same booking payload | Same authorized rooms |
| `booking:accepted` | Same booking payload | Same authorized rooms |
| `booking:rejected` | Same booking payload | Same authorized rooms |
| `booking:completed` | Same booking payload | Same authorized rooms |
| `booking:cancelled` | Same booking payload | Same authorized rooms |
| `tracking:location` | `{ bookingId, latitude, longitude, accuracy?, heading?, speed?, timestamp, isStale }` | `booking:{id}`, `admin` |
| `tracking:stale` | `{ bookingId, timestamp }` | `booking:{id}`, `admin` (or joining socket if snapshot is stale) |

---

## 6. Location Update Implementation

For every `driver:location:update` event:

1. Verifies `socket.user.role === 'DRIVER'`.
2. Guards against `null`/non-object payloads, invalid MongoDB ObjectIds, out-of-range coordinates (`latitude` ∈ `[-90, 90]`, `longitude` ∈ `[-180, 180]`), and invalid optional telemetry (`accuracy` ∈ `[0, 10000]`, `heading` ∈ `[0, 360]`, `speed` ∈ `[0, 1000]`).
3. Verifies Driver profile exists, `employmentStatus === 'ACTIVE'`, and `licenceVerificationStatus === 'VERIFIED'`.
4. Verifies `driver.assignedAmbulance === input.ambulanceId`.
5. Verifies booking exists, is assigned to that Driver, and uses that exact ambulance.
6. Verifies `booking.status` is in `LOCATION_REPORTING_STATUSES` (`ACCEPTED`, `ARRIVED`, `IN_PROGRESS`) — rejects `PENDING`, `COMPLETED`, `CANCELLED`, and `REJECTED` with `409`.
7. Applies atomic per-driver rate limiting (`driverLastLocationAt` `Map`, default 1 update per `1000ms`) reserved *before* awaiting DB persistence so concurrent emits cannot bypass throttling.
8. Persists location using `trackingService.recordLocation` with a server-generated `recordedAt` timestamp.
9. Broadcasts only minimal, non-PII payload to `booking:{bookingId}` and `admin`.

---

## 7. Frontend Socket.IO Integration

- `frontend/src/services/socket.js` — singleton Socket.IO client reusing HttpOnly cookie auth (`withCredentials: true`), configurable `VITE_SOCKET_URL`, reconnection backoff (`1s`–`10s`), optional `setSocketAuthToken`, and duplicate-connection prevention.
- `frontend/src/context/SocketContext.jsx` — fixed Socket.IO v4 Manager listeners (`socket.io.on('reconnect_attempt' | 'reconnect' | 'reconnect_failed')`), exposes `{ socket, status, error, isConnected, connect, disconnect }`, stops reconnecting on `AUTHENTICATION_FAILED`, disconnects on logout, and cleans up all listeners on unmount.
- `frontend/src/hooks/useBookingTracking.js` — reusable hook that joins `booking:{bookingId}`, automatically re-joins on socket reconnect, processes `booking:status` / `tracking:location` / `tracking:stale`, runs a 10s stale-age check, falls back to 10s authorized HTTP polling whenever Socket.IO is not connected, and cleans up on unmount/status change.
- `frontend/src/hooks/useDriverLocationSharing.js` — reusable hook for active Driver trips (`ACCEPTED`, `ARRIVED`, `IN_PROGRESS`) using `navigator.geolocation.watchPosition`, throttling updates (`>= 1200ms`), falling back to REST `POST /api/tracking/location` when disconnected, handling `PERMISSION_DENIED` / `POSITION_UNAVAILABLE` / `TIMEOUT`, warning on inaccurate GPS (`> 100m`), tracking tab visibility (`visibilitychange`), and stopping automatically when a trip ends.

---

## 8. Leaflet Configuration

- Installed compatible versions already present in `frontend/package.json`: `leaflet ^1.9.4`, `react-leaflet ^4.2.1`, `socket.io-client ^4.8.1`.
- Leaflet CSS imported in `frontend/src/styles/index.css` and `AmbulanceMap.jsx`.
- Default marker asset paths fixed for Vite production builds in `frontend/src/components/map/mapConfig.js` using imported PNG assets (`marker-icon-2x.png`, `marker-icon.png`, `marker-shadow.png`) and `L.Icon.Default.mergeOptions`.
- Uses OpenStreetMap tiles with proper attribution by default, configurable via `VITE_TILE_SERVER_URL` and `VITE_TILE_ATTRIBUTION` so production deployments can swap to a dedicated tile provider adhering to usage policies.

---

## 9. Reusable Map Components Created

All under `frontend/src/components/map/`:

- `mapConfig.js` — Vite marker icon fix, tile config, design system palette (`#DC2626`, `#B91C1C`, `#F97316`, `#FAFAFA`, `#FFF1E8`, `#171717`, `#525252`, `#16A34A`), and badge icon factory (with heading arrow and stale/selected states).
- `AmbulanceMap.jsx` — base responsive Leaflet map with `ResizeObserver` `invalidateSize()`, smart viewport fitting that does not hijack user panning/zooming on every live tick, click handler support, and custom controls.
- `LiveTrackingMap.jsx` — full tracking map supporting single or multiple ambulance markers, pickup, destination hospital, user location, accuracy circles, optional real road route `Polyline`, legend, and pickup selection.
- `PickupLocationMarker.jsx` — draggable pickup pin (`P`) with coordinates popup.
- `HospitalMarker.jsx` — hospital marker (`H`) with name/address popup.
- `AmbulanceMarker.jsx` — ambulance marker (`A`) with heading indicator, selected/stale styling, accuracy circle, speed, and freshness timestamp popup.
- `UserLocationMarker.jsx` — user GPS marker (`U`) with accuracy circle.
- `MapControls.jsx` — accessible zoom in, zoom out, fit-all-markers, and recenter controls.
- `index.js` — barrel export.

---

## 10. Pages Integrated

- **`BookingPage.jsx`** — interactive map showing user GPS location (when requested), clickable/draggable pickup marker, destination hospital marker, available ambulance markers (clickable to select), optional configured place-name search, and explicit protection against overwriting manually entered coordinates.
- **`BookingDetailsPage.jsx`** — live tracking map via `useBookingTracking`, live connection status dot/label, HTTP polling fallback indicator, stale badge, accuracy & speed readouts, honest straight-line distance vs. optional configured road route/ETA, and cancellation button.
- **`DriverDashboardPage.jsx`** — active trip map showing driver current GPS location, pickup point, and destination hospital; clear sharing indicator (`Socket.IO`, `HTTP fallback`, or error); Geolocation error handling, low-accuracy warning, and background tab notice; live `booking:created` and `booking:status` updates.
- **`HospitalDashboardPage.jsx`** — live Socket.IO `booking:created` and `booking:status` subscriptions so relevant hospital bookings update without refreshing.
- **`AdminLiveMonitor.jsx` & restored `AdminDashboardPage.jsx`** — restored the missing `AdminDashboardPage.jsx` (fixing the Vite build blocker) with KPI overview cards, hospital approval actions, driver verification actions, live booking updates, and multi-ambulance `AdminLiveMonitor` keyed by `bookingId` that removes terminal trips automatically.

---

## 11. Routing & Distance

- **Backend**: `backend/src/utils/calculateDistance.js` implements a Haversine straight-line (great-circle) distance calculation in km (returning `null` for missing/invalid coordinates).
- **Frontend**: `frontend/src/utils/geo.js` provides `calculateStraightLineDistanceKm`, `formatDistance`, `formatDuration`, `isLocationTimestampStale`, and optional `fetchRoadRoute` (OSRM-compatible) / `searchPickupPlaces` (Nominatim-compatible).
- No fake road lines or fabricated ETAs are ever displayed. When `VITE_ROUTING_API_URL` is not configured, the UI explicitly displays **straight-line distance** and labels **Road route & ETA: unavailable**.

---

## 12. Security Safeguards

- Single shared JWT authentication mechanism across REST and Socket.IO (including `passwordChangedAt` invalidation and `isActive` check).
- Server-enforced room membership (`user`, `driver`, `hospital`, `admin`, `booking`) derived strictly from MongoDB records.
- Strict coordinate, ObjectId, accuracy, heading, and speed validation on socket updates.
- Active/verified driver, assigned ambulance, assigned booking, and `LOCATION_REPORTING_STATUSES` checks before persisting any coordinate.
- Atomic per-driver rate limiting preventing concurrent burst bypasses.
- Minimal non-PII location broadcast payloads with server-generated timestamps.
- Socket broadcast errors caught cleanly so committed REST booking operations are never disrupted.

---

## 13. Tests Executed

### Backend (`backend/npm test`)
- `src/tests/socketIntegration.test.js` (expanded): missing/invalid/expired JWTs, inactive account, `passwordChangedAt` expiry, User/Driver/Admin/Hospital room authorization, stale snapshot on join, invalid coordinates/telemetry/null payloads, non-driver & cross-ambulance rejection, `PENDING`/`COMPLETED`/`CANCELLED`/`REJECTED` trip restrictions, concurrent rate limiting (`429`), authorized-only live broadcasts, and single `booking:status` lifecycle emissions across rooms.
- `src/tests/distance.test.js` (new): identical coordinates, Pune–Mumbai great-circle approximation, invalid/missing coordinate handling.
- All 13 pre-existing suites retained unchanged.

### Frontend
- Production build: `npm run build` (`vite build`).
- Playwright E2E (`frontend/e2e/tracking-and-maps.spec.js`) at desktop `1440×900` and mobile `390×844` using mocked API/Socket.IO/Geolocation and stubbed OSM tile responses:
  - `BookingPage` map rendering, zoom controls, pickup/hospital/ambulance markers.
  - `BookingDetailsPage` polling fallback, stale alert, honest route/ETA messaging.
  - `DriverDashboardPage` Geolocation permission denial handling and active trip map.
  - `AdminDashboardPage` overview, live operations monitor, zero horizontal overflow.

---

## 14. Test Results

| Check | Result |
|---|---|
| Backend Jest suite (`npm test`) | **Passed** — 15 suites, 121 tests passed, 0 failed |
| Frontend production build (`npm run build`) | **Passed** — 1,794 modules transformed (`dist/assets/index-Bep_v0aQ.js`) |
| `git diff --check` | **Passed** — no whitespace/patch errors |
| Playwright `tracking-and-maps.spec.js` (desktop 1440px) | **Passed** — 4/4 tests passed |
| Playwright `tracking-and-maps.spec.js` (mobile 390px) | **Passed** — 4/4 tests passed |

*(Note: After all 8 Playwright tests reported `ok`, the Playwright process on Windows remained open holding the spawned Vite `webServer` handle and was stopped cleanly after verifying all 8 passed lines in the task log.)*

---

## 15. Remaining Limitations

- **Public OSM tiles**: Default tile URL uses `tile.openstreetmap.org`, which is suitable for development/demos but should be replaced via `VITE_TILE_SERVER_URL` for high-traffic production use.
- **External routing & geocoding**: No OSRM or Nominatim server is provisioned by default, so road routes, turn-by-turn ETAs, and place-name search remain disabled until configured via `VITE_ROUTING_API_URL` and `VITE_GEOCODING_API_URL`.
- **Single-process Socket.IO adapter**: Room broadcasts and the in-memory `driverLastLocationAt` rate limiter operate in-process; horizontally scaling multiple backend instances will require a Redis adapter and shared rate-limit store.
- **Live DB multi-session browser run**: Playwright tracking tests use mocked API/Socket/Geolocation responses because no seeded multi-role E2E credentials were provided.

---

## 16. Environment Variables Required

### Backend (`backend/.env`)
- `NODE_ENV`, `PORT`, `MONGODB_URI`, `JWT_SECRET` (min 32 chars, non-placeholder), `CLIENT_URL` (required for Socket.IO CORS)
- Optional tracking overrides:
  - `LOCATION_RATE_LIMIT_MS=1000`
  - `LOCATION_STALE_AFTER_MS=60000`

### Frontend (`frontend/.env`)
- `VITE_API_BASE_URL=http://localhost:5000/api`
- `VITE_SOCKET_URL=http://localhost:5000`
- Optional map/routing/geocoding overrides:
  - `VITE_TILE_SERVER_URL=https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`
  - `VITE_TILE_ATTRIBUTION=...`
  - `VITE_ROUTING_API_URL=` (optional OSRM base URL)
  - `VITE_GEOCODING_API_URL=` (optional Nominatim search URL)
  - `VITE_LOCATION_STALE_AFTER_MS=60000`

---

## 17. Instructions to Run the Project

1. **Backend**:
   ```powershell
   cd backend
   npm install
   npm run dev
   ```
   Run tests:
   ```powershell
   npm test
   ```
2. **Frontend**:
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Build production bundle:
   ```powershell
   npm run build
   ```
   Run Playwright tests (desktop `1440px` and mobile `390px`):
   ```powershell
   npx playwright test e2e/tracking-and-maps.spec.js
   ```
