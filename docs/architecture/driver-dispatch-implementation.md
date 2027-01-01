# MyAmbulance Real-Time Driver Dispatch Implementation Report

Date: 2026-12-26  
Project: `MyAmbulance` (`backend/` + `frontend/`)

---

## 1. Objective & Architecture Preserved

Implemented a complete Ola/Uber-style real-time ambulance booking and Driver dispatch workflow integrated directly into the existing MyAmbulance architecture:

- Preserved all existing `BOOKING_STATUS` enum values (`PENDING`, `ACCEPTED`, `REJECTED`, `ARRIVED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`). No new booking statuses were invented.
- Preserved JWT authentication, HttpOnly cookie auth, role-based authorization, `originProtection`, email-verification enforcement (`isVerified === true`), and idempotency keys.
- Preserved existing Socket.IO rooms/tracking, Leaflet maps, and HTTP polling fallback.
- Kept HTTP REST APIs as the single source of truth; Socket.IO delivers targeted real-time notifications and live updates.
- Did not reset, delete, or overwrite any records in the `myambulance` MongoDB database.

---

## 2. Backend Dispatch Engine

### Model Extension (`backend/src/models/Booking.js`)
Added an optional `dispatch` subdocument (fully backward-compatible with existing records):
- `state`: `'OFFERING' | 'ACCEPTED' | 'NO_DRIVER_AVAILABLE' | 'CANCELLED'`
- `currentDriver`, `currentAmbulance`
- `offeredAt`, `expiresAt`, `attempt`
- `rejectedDriverIds[]`, `timedOutDriverIds[]` (guarantees no Driver receives the same booking offer twice)
- `history[]` (persists every `OFFERED`, `ACCEPTED`, `REJECTED`, `TIMED_OUT`, `NO_DRIVER_AVAILABLE`, `CANCELLED` event with timestamp and optional reason)

### Candidate Matching (`backend/src/services/matchingService.js`)
- `findNextEligibleCandidate(...)` queries active, `READY`, `AVAILABLE` ambulances belonging to active `APPROVED` hospitals, matching `requestedCategory` and `requiredFacilities`, with active/verified assigned Drivers whose `User` account is active and verified, excluding Drivers in `rejectedDriverIds ∪ timedOutDriverIds`.
- Ranks eligible candidates nearest-first using Haversine straight-line distance from pickup (preferring latest recorded `Location`, falling back to operator hospital coordinates).

### Dispatch Orchestration (`backend/src/services/dispatchService.js`)
- **Initial offer (`buildInitialDispatch` + `emitOfferForBooking` + `scheduleOfferTimeout`)**: Initializes attempt `#1`, persists `dispatch.expiresAt`, sends targeted `dispatch:offer` **only** to `driver:{currentDriverId}`, and schedules a configurable response timeout (`DISPATCH_OFFER_TIMEOUT_MS`, default `30000` ms).
- **Atomic accept (`acceptOffer`)**: Runs inside a MongoDB transaction using conditional `Booking.findOneAndUpdate({ _id, status: 'PENDING', driver: driver._id }, ...)`, verifying active/verified Driver eligibility and unexpired offer. Prevents duplicate or cross-driver acceptance (returns HTTP `409` or `404`). Cancels the timeout timer, closes the offer card (`dispatch:offer:closed`), and notifies User/Admin/Hospital (`booking:accepted` + `booking:status` with safe `driverDetails` & `ambulanceDetails`).
- **Reject & Redispatch (`rejectOffer`)**: Records the Driver in `rejectedDriverIds`, logs `REJECTED` in `history`, releases the declined ambulance back to `AVAILABLE`, and atomically reserves + offers to the next eligible Driver (attempt `#n+1`). If no eligible Driver remains, transitions booking to `REJECTED` with `dispatch.state = 'NO_DRIVER_AVAILABLE'` and emits `dispatch:no_driver` + `booking:rejected`.
- **Timeout & Expiry Sweeper (`handleOfferTimeout`, `processExpiredOffers`, `backend/src/jobs/bookingCleanup.js`)**: Automatically expires unanswered offers, logs `TIMED_OUT`, adds the Driver to `timedOutDriverIds`, releases their ambulance, and advances to the next eligible Driver (or `NO_DRIVER_AVAILABLE`). The periodic sweeper (`DISPATCH_SWEEP_INTERVAL_MS`, default `5000` ms) starts in `server.js` so expired offers are still recovered across server restarts.
- **Safe enrichment (`enrichBookingResponse`)**: Adds non-PII `driverDetails` (`displayName`, `experienceYears`), `ambulanceDetails` (`registrationNumber`, `category`, `facilities`), `destinationHospitalDetails`, and `distanceKm` to booking responses when MongoDB is connected.

### Socket.IO Events Added (`backend/src/sockets/realtimeEvents.js`)
| Event | Target Room(s) | Purpose |
|---|---|---|
| `dispatch:offer` | `driver:{driverId}` **only** | Targeted incoming offer card (never leaked to unrelated Drivers or admin). |
| `dispatch:offer:closed` | `driver:{driverId}` **only** | Closes offer card on `ACCEPTED`, `REJECTED`, `TIMED_OUT`, or `CANCELLED`. |
| `dispatch:redispatched` | `booking:{id}`, `user:{id}`, `hospital:{id}`, `admin` | Notifies User/Admin that the request rolled over to the next eligible Driver. |
| `dispatch:no_driver` | `booking:{id}`, `user:{id}`, `hospital:{id}`, `admin` | Notifies User/Admin that no eligible Driver is available. |

---

## 3. Frontend Integration

### User Booking Flow
- **`frontend/src/pages/public/Homepage.jsx`**: Keeps `Search Ambulances` strictly as a search (never creates a booking). Each search result includes a **`Request Ambulance`** / **`Sign in to request`** CTA carrying the user's pickup coordinates, destination hospital, category, and facilities to `/patient/book` via router state.
- **`frontend/src/pages/patient/BookingPage.jsx`**: Reads pre-filled route state, shows selected trip summary, presents a clear **`Request Ambulance`** button after selecting an ambulance, submits via `POST /api/bookings` with `Idempotency-Key`, and navigates directly to `/patient/bookings/:bookingId`.

### User Real-Time Status (`frontend/src/hooks/useBookingTracking.js` & `BookingDetailsPage.jsx`)
- Displays an Ola/Uber-style dispatch status banner & live countdown (`dispatch.expiresAt`) plus status timeline (`Request submitted` → `Waiting for Driver acceptance` → `Driver accepted` → `Arrived / Onboard` → `Completed`).
- Displays safe **Driver details** (`displayName`, `experienceYears`) and **Ambulance details** (`registrationNumber`, `category`, `facilities`).
- Handles `dispatch:redispatched` (attempt `#2+`), `dispatch:no_driver`, `booking:accepted`, `booking:rejected`, `tracking:location`, and `tracking:stale` live without refresh.
- Retains 10s HTTP polling for **both** booking status and location when Socket.IO is disconnected.

### Driver Incoming Request Card (`frontend/src/pages/driver/DriverDashboardPage.jsx`)
- Prominent incoming request card (appears live via `dispatch:offer` **and** recovers automatically from `GET /api/bookings` on reconnect/refresh!) showing:
  - Pickup address
  - Destination hospital
  - Straight-line distance (`km away`, if available)
  - Ambulance category
  - Required medical facilities
  - Request time & live response countdown (`s left`)
  - **Accept** and **Reject** buttons
- Closes offer cards cleanly on accept, reject, timeout, or cancellation.

### Admin Dispatch Visibility (`frontend/src/pages/admin/AdminDashboardPage.jsx`)
- Added live filter buttons: **All**, **Pending**, **Accepted**, **Rejected**, **Assigned drivers**, **Unassigned**.
- Displays assigned Driver name (or `Unassigned`), dispatch attempt number, rejection count, and timeout count per booking; refreshes live on `booking:created`, `booking:status`, `dispatch:redispatched`, and `dispatch:no_driver`.

---

## 4. Files Modified / Added

### Added
- `backend/src/services/dispatchService.js`
- `backend/src/scripts/verifyLiveDispatch.js`
- `MYAMBULANCE_DRIVER_DISPATCH_IMPLEMENTATION_REPORT.md`

### Modified
- `backend/src/config/environment.js`
- `backend/.env.example`
- `backend/src/models/Booking.js`
- `backend/src/services/matchingService.js`
- `backend/src/services/bookingService.js`
- `backend/src/controllers/bookingController.js`
- `backend/src/sockets/realtimeEvents.js`
- `backend/src/jobs/bookingCleanup.js`
- `backend/src/server.js`
- `frontend/src/pages/public/Homepage.jsx`
- `frontend/src/pages/patient/BookingPage.jsx`
- `frontend/src/hooks/useBookingTracking.js`
- `frontend/src/pages/patient/BookingDetailsPage.jsx`
- `frontend/src/pages/driver/DriverDashboardPage.jsx`
- `frontend/src/pages/admin/AdminDashboardPage.jsx`

---

## 5. Verification Performed (Real MongoDB + HTTP + Socket.IO)

Ran [verifyLiveDispatch.js](file:///c:/Users/LENOVO/Downloads/MyAmbulance-project/backend/src/scripts/verifyLiveDispatch.js) against an **isolated temporary database** (`myambulance_dispatch_verify_<timestamp>`) on the live MongoDB replica set `rs0` (dropped on exit so the `myambulance` database stayed 100% untouched), using **real Express HTTP routes** and **4 separate live Socket.IO client sessions** (`User`, `Driver 1`, `Driver 2`, `Admin`):

| Scenario Verified Live | Result |
|---|---|
| 1. User submits `POST /api/bookings` | Passed (HTTP `201`) |
| 2. Booking persisted in MongoDB (`PENDING` / `OFFERING`) | Passed |
| 3. **Only Driver 1** receives `dispatch:offer` (Driver 2 receives `0` offers) | Passed |
| 4. Driver 1 rejects (`PATCH /api/bookings/:id/reject`) → closes Driver 1 card, Driver 2 receives attempt `#2`, User receives `dispatch:redispatched` | Passed |
| 5. Driver 1 late accept rejected (`404`/`409`) | Passed |
| 6. Concurrent duplicate Driver 2 accepts → exactly one `200`, one `409` | Passed |
| 7. User & Admin receive `booking:accepted` with safe Driver Two details | Passed |
| 8. Driver 2 sends live GPS via `driver:location:update` → User receives `tracking:location` | Passed |
| 9. Driver 1 response **timeout** → `TIMED_OUT`, auto-dispatches attempt `#2` to Driver 2 | Passed |
| 10. Reconnect recovery: Driver 2 `GET /api/bookings` returns persisted pending offer | Passed |
| 11. Driver 2 rejects when no backup Driver remains → `REJECTED` / `NO_DRIVER_AVAILABLE` + User receives `dispatch:no_driver`; full persisted history: `["OFFERED","TIMED_OUT","OFFERED","REJECTED","NO_DRIVER_AVAILABLE"]` | Passed |

### Regression & Build Results

| Check | Result |
|---|---|
| Live multi-session dispatch (`verifyLiveDispatch.js`) | **Passed** (`ALL_LIVE_DISPATCH_SCENARIOS_PASSED`) |
| Main `myambulance` DB safety check | **Passed** (`users: 19, hospitals: 16, ambulances: 0, drivers: 0, bookings: 0, locations: 0` — unchanged) |
| Backend Jest suite (`npm test`) | **Passed** — 15 suites, 121 tests passed, 0 failed |
| Frontend production build (`npm run build`) | **Passed** — 1,794 modules transformed |
| `git diff --check` | **Passed** |

---

## 6. Remaining Limitations

- **Live `myambulance` database still has no ambulances, drivers, or fresh GPS locations**: Only hospitals (`16`) and users (`19`, with the 3 original `PATIENT` accounts still `isVerified: false`) exist in `myambulance`. Real end-user browser booking in the `myambulance` database requires verified `PATIENT` accounts plus active, verified `DRIVER` accounts with assigned `READY` / `AVAILABLE` ambulances reporting recent GPS coordinates.
- **Single-process Socket.IO & in-memory timers**: The `offerTimers` map and Socket.IO broadcasts operate in-process. The MongoDB-backed `processExpiredOffers` sweeper already makes timeouts durable across restarts; multi-instance horizontal scaling would require a Socket.IO Redis adapter.
- **Mongoose deprecation warning**: Existing `findOneAndUpdate` calls pass `{ new: true }`, which prints a Mongoose 9 deprecation warning recommending `{ returnDocument: 'after' }`. Left unchanged in existing services to avoid unrelated churn.
