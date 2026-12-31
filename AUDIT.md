# MyAmbulance read-only audit

Audit basis: source inspection of the current worktree on 2026-12-31. Existing uncommitted frontend changes were not modified. I did not run tests, start the application, seed data, call the API, or connect to MongoDB. The test setup does not establish a separate database: `backend/src/tests/setupEnv.cjs:2` sets only `JWT_SECRET`; the tests mostly mock Mongoose, and `backend/src/tests/environment.test.js:6` contains a test URI only as a validation fixture. The frontend Playwright configuration has no database isolation (`frontend/playwright.config.js:18-24`). Running backend or E2E tests could therefore use a real configured service if the environment were inherited, so they were not run.

No secrets, tokens, credentials, database contents, or personal records are included below. Environment values are listed by name only.

## 1. Structure, run commands, and configuration names

Top level:

```text
backend/
  src/{config,controllers,jobs,middleware,models,routes,scripts,services,sockets,tests,utils,validators}
  package.json
  .env.example
frontend/
  src/{assets,components,config,context,hooks,images,layouts,pages,routes,services,styles,utils}
  e2e/
  package.json
  .env.example
README.md
package.json
```

Backend layers are Express app/server, routes, controllers, services, Mongoose models, validators and middleware. Socket.IO is initialized by `backend/src/server.js:10-18`. The frontend is a Vite React app; `frontend/src/App.jsx:6-12` installs auth, socket and route providers.

Run, as documented by `README.md` and package scripts:

```text
cd backend
npm install
copy .env.example .env       # PowerShell equivalent of cp
npm run dev                  # or npm start

cd frontend
npm install
copy .env.example .env
npm run dev

frontend: npm run build
frontend: npm run e2e       # not run; DB isolation is not proven
backend: npm test           # not run; DB isolation is not proven
```

Environment variable names only:

- Backend: `NODE_ENV`, `PORT`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `AUTH_COOKIE_NAME`, `AUTH_COOKIE_MAX_AGE_MS`, `PASSWORD_RESET_EXPIRES_MS`, `EMAIL_VERIFICATION_EXPIRES_MS`, `CLIENT_URL`, `EMAIL_FROM`, `EMAIL_SERVICE_URL`, `EMAIL_SERVICE_TOKEN`, `EMAIL_VERIFICATION_URL`, `LOCATION_RATE_LIMIT_MS`, `LOCATION_STALE_AFTER_MS`, `DISPATCH_OFFER_TIMEOUT_MS`, `DISPATCH_SWEEP_INTERVAL_MS`.
- Frontend: `VITE_API_BASE_URL`, `VITE_SOCKET_URL`, `VITE_TILE_SERVER_URL`, `VITE_TILE_ATTRIBUTION`, `VITE_ROUTING_API_URL`, `VITE_GEOCODING_API_URL`, `VITE_LOCATION_STALE_AFTER_MS`.
- E2E-only names referenced by `frontend/e2e/role-workflows.spec.js`: `E2E_BASE_URL`, `E2E_USER_EMAIL`, `E2E_USER_PASSWORD`, `E2E_DRIVER_EMAIL`, `E2E_DRIVER_PASSWORD`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`, `E2E_HOSPITAL_EMAIL`.

`backend/src/config/environment.js:4-54` loads `backend/.env`; `backend/src/config/db.js:4-19` connects directly to `MONGODB_URI`. There is no repository-level test database bootstrap, teardown, or isolation guard.

## 2. Current inventory

### Models

Implemented Mongoose models and exact files: `backend/src/models/User.js`, `Hospital.js`, `Ambulance.js`, `Driver.js`, `Booking.js`, and `Location.js`. Reserved/empty model files are `backend/src/models/AuditLog.js`, `Feedback.js`, `Notification.js`, and `Payment.js`.

Important persisted relationships: Hospital has an `ownerUser` and approval/active flags (`backend/src/models/Hospital.js:5-55`); Ambulance has Hospital, optional assigned Driver, operational and availability state (`backend/src/models/Ambulance.js:27-78`); Booking stores User, Ambulance, optional Driver, destination Hospital, pickup GeoJSON, status, dispatch history and reservation indexes (`backend/src/models/Booking.js:73-156`); Location stores Ambulance, Driver, optional Booking, GeoJSON and telemetry (`backend/src/models/Location.js:24-61`).

### Mounted API routes

Mounted in `backend/src/app.js:22-35`:

- `GET /health`.
- `/api/auth` (`backend/src/routes/authRoutes.js`): `POST /register`, `POST /login`, `POST /logout`, `GET /me`, `POST /forgot-password`, `POST /reset-password`, `POST /verify-email`, `POST /resend-verification`.
- `/api/users` (`userRoutes.js`): `GET /me`, `PATCH /me`.
- `/api/hospitals` (`hospitalRoutes.js`): `GET /`, `POST /`, `PATCH /:hospitalId/approval`, `GET /:hospitalId`, `PATCH /:hospitalId`.
- `/api/ambulances` (`ambulanceRoutes.js`): `GET /`, `GET /search`, `GET /available`, `POST /`, `PATCH /:ambulanceId/status`, `PATCH /:ambulanceId/availability`, `DELETE /:ambulanceId`, `GET /:ambulanceId`, `PATCH /:ambulanceId`.
- `/api/bookings` (`bookingRoutes.js`): `POST /`, `GET /`, `GET /:bookingId`, `PATCH /:bookingId/accept`, `PATCH /:bookingId/reject`, `PATCH /:bookingId/status`, `PATCH /:bookingId/cancel`.
- `/api/drivers` (`driverRoutes.js`): `GET /me`, `PATCH /me`.
- `/api/admin` (`adminRoutes.js`): `GET /overview`, `GET /users`, `GET /drivers`, `PATCH /drivers/:driverId/verification`.
- `/api/tracking` (`trackingRoutes.js`): `GET /bookings/:bookingId/location`, `POST /location`.

Unmounted route modules: `backend/src/routes/feedbackRoutes.js`, `notificationRoutes.js`, `patientRoutes.js`, and `paymentRoutes.js` export empty routers.

### Socket events and rooms

Socket authentication is configured in `backend/src/sockets/socket.js:24-67` using JWT/cookie/bearer credentials and active-user/password-change checks. Role rooms are joined in `backend/src/sockets/notificationSocket.js:49-64`: `user:<userId>`, `admin`, `driver:<driverId>`, and `hospital:<hospitalId>`. Booking rooms are authorization-checked and joined/left by `booking:join` and `booking:leave` in `backend/src/sockets/trackingSocket.js:77-123`.

Client/server events currently present: `booking:join`, `booking:leave`, `admin:join`, `driver:location:update`, `booking:status`, `booking:created`, `booking:accepted`, `booking:completed`, `booking:cancelled`, `dispatch:offer`, `dispatch:offer:closed`, `dispatch:redispatched`, `dispatch:no_driver`, `tracking:location`, and `tracking:stale`. Emission locations are `backend/src/sockets/realtimeEvents.js:22-127`; frontend subscriptions are in `frontend/src/hooks/useBookingTracking.js:25-105`, `frontend/src/pages/driver/DriverDashboardPage.jsx:114-125`, `frontend/src/pages/admin/AdminDashboardPage.jsx:57-78`, and `frontend/src/pages/hospital/HospitalDashboardPage.jsx:43-63`.

### Frontend pages/routes

Routes are in `frontend/src/routes/AppRoutes.jsx:27-73`:

- Public: `/` and `/find-ambulance` -> `frontend/src/pages/public/Homepage.jsx`; `/404` -> `NotFoundPage.jsx`; `/unauthorized` -> `UnauthorizedPage.jsx`.
- Auth: `/login` redirect; `/login/user`, `/login/driver`, `/login/admin` -> `frontend/src/pages/auth/LoginPage.jsx`; `/register` -> `RegisterPage.jsx`; `/verify-email` -> `VerifyEmailPage.jsx`; `/forgot-password` -> `ForgotPasswordPage.jsx`; `/reset-password` -> `ResetPasswordPage.jsx`.
- Patient: `/patient` -> `PatientDashboardPage.jsx`; `/patient/book` -> `BookingPage.jsx`; `/patient/bookings` -> `BookingHistoryPage.jsx`; `/patient/bookings/:bookingId` -> `BookingDetailsPage.jsx`; `/patient/profile` -> `ProfilePage.jsx`.
- Driver: `/driver` -> `DriverDashboardPage.jsx`; `/driver/profile` -> `ProfilePage.jsx`.
- Hospital: `/hospital` -> `HospitalDashboardPage.jsx`; `/hospital/profile` -> `ProfilePage.jsx`.
- Admin: `/admin` -> `AdminDashboardPage.jsx`; `/admin/profile` -> `ProfilePage.jsx`.

Supporting tracking/map files: `frontend/src/components/map/AmbulanceMap.jsx`, `LiveTrackingMap.jsx`, `AmbulanceMarker.jsx`, `HospitalMarker.jsx`, `PickupLocationMarker.jsx`, `UserLocationMarker.jsx`, `MapControls.jsx`, `mapConfig.js`; `frontend/src/hooks/useBookingTracking.js`, `useDriverLocationSharing.js`; `frontend/src/context/SocketContext.jsx` and `frontend/src/services/socket.js`.

## 3. Handover Modules 1-10 matrix

| Module | Status | Evidence and limitation |
|---|---|---|
| 1. Authentication and authorization | Connected | Auth routes are mounted (`backend/src/app.js:26`), auth UI calls the API, protected routes use `ProtectedRoute` (`frontend/src/routes/AppRoutes.jsx:43-68`), and role middleware is applied. Email provider delivery and full browser journeys are **Unverified**. Logout clears the cookie but has no general bearer-token revocation (`backend/src/controllers/authController.js:36-39`). |
| 2. User/profile management | Partial | User profile is connected through `frontend/src/pages/profile/ProfilePage.jsx` and `/api/users/me`; Driver has profile API/UI (`driverRoutes.js:18-20`). Hospital/Driver operational profile fields, provisioning and qualifications are incomplete. |
| 3. Ambulance management | Partial | CRUD/status/availability/search endpoints exist (`backend/src/routes/ambulanceRoutes.js:31-39`) and the hospital dashboard reads fleet data (`frontend/src/pages/hospital/HospitalDashboardPage.jsx:24-33`). There is no complete ambulance assignment/approval management UI, and public search can expose an ambulance whose operator Hospital is not approved (see Section 5). |
| 4. Location/map integration | Partial | Leaflet maps and pickup selection exist (`frontend/src/components/map/AmbulanceMap.jsx:87-100`, `BookingPage.jsx:133-140`); driver GPS ingestion exists in socket and HTTP paths (`backend/src/sockets/trackingSocket.js:134-203`, `trackingRoutes.js:12-13`). Geocoding and road routing depend on optional variables; ETA is not supplied when routing is absent. |
| 5. Booking/emergency requests | Connected | The patient form calls `createBooking` (`frontend/src/pages/patient/BookingPage.jsx:195-230`), the route/controller/service are connected (`backend/src/routes/bookingRoutes.js:24`, `bookingController.js:7-17`), and reservation/idempotency transactions are implemented (`bookingService.js:67-164`). Live Mongo replica-set behavior and a real two-user journey are **Unverified**. |
| 6. Matching/allocation | Partial | Reject/timeout re-dispatch ranks eligible candidates in `matchingService.js:25-112` and `dispatchService.js:312-474`. Initial create does not call matching; it uses the ambulance selected by the patient and only validates its assigned driver (`bookingService.js:103-128`). |
| 7. Driver dashboard/trips | Partial | Driver offer, accept/reject and lifecycle buttons exist (`DriverDashboardPage.jsx:302-461`) and call booking APIs. Driver provisioning/assignment is not an end-user workflow, and full browser/multi-user behavior is **Unverified**. |
| 8. Real-time tracking/notifications | Partial | Authenticated Socket.IO, booking rooms, targeted offers, location events, reconnect handling and HTTP polling fallback exist. Notification model/routes remain empty, stale emission is only produced on snapshot/join or explicit helper use, and no runtime resilience test was run. |
| 9. Admin dashboard | Partial | Overview, users, drivers, verification, hospital approval and booking monitor are wired (`AdminDashboardPage.jsx:24-280`; `adminRoutes.js:19-23`). Ambulance CRUD, manual allocation, complaints, persisted audit events and full reports are missing. |
| 10. Hospital management | Partial | Hospital CRUD/approval/directory logic exists (`hospitalRoutes.js:24-28`) and `HospitalDashboardPage.jsx:24-156` reads profile, fleet and scoped bookings. Fleet mutation/driver assignment/referral workflows are incomplete; visible hospital counts/data are **Unverified** because no DB query was run. |

## 4. Booking trace and breakpoints

1. **User submit.** `frontend/src/pages/patient/BookingPage.jsx:195-230` validates selection and sends `createBooking` with `ambulanceId`, destination Hospital, pickup coordinates, category and facilities. Public discovery links into this page from `frontend/src/pages/public/Homepage.jsx:156` but does not create a booking itself.

2. **API.** `backend/src/routes/bookingRoutes.js:24` protects `POST /api/bookings` with origin protection, auth, PATIENT role and validation. `backend/src/controllers/bookingController.js:7-17` calls the service, emits `booking:created`, then sends the offer if `booking.driverId` exists.

3. **MongoDB.** `backend/src/services/bookingService.js:79-153` starts a Mongoose session, verifies the User, selected Ambulance, operator and destination Hospital, verifies the selected assigned Driver, reserves the Ambulance atomically, and creates Booking. `backend/src/models/Booking.js:149-156` adds unique reference, active-ambulance and idempotency indexes. A standalone MongoDB returns 503 by design (`bookingService.js:163-165`). This transaction path is not live-verified.

4. **Driver matching.** This is the first break in the requested trace. Create does not call `matchingService.findNextEligibleCandidate`; it accepts the user-selected ambulance and calls `assertDriverEligible` (`bookingService.js:103-128`). If the selected ambulance has no assigned active/verified Driver, creation fails instead of matching another candidate. Matching is invoked only during decline/timeout (`dispatchService.js:354-361`).

5. **Socket emit.** When a driver was already attached, `bookingController.js:11-16` invokes `emitOfferForBooking`; `dispatchService.js:158-179` builds the safe offer and `realtimeEvents.js:63-66` emits `dispatch:offer` to exactly `driver:<driverId>`.

6. **Driver room and screen.** Socket authentication and role-room joining are in `backend/src/sockets/socket.js:48-67` and `notificationSocket.js:53-59`. `frontend/src/pages/driver/DriverDashboardPage.jsx:114-125` listens for `dispatch:offer`, while `:302-380` renders Accept/Reject controls. Room delivery is code-connected but runtime delivery is **Unverified**.

7. **Accept/reject.** Accept is `PATCH /api/bookings/:bookingId/accept` (`bookingRoutes.js:27`, `bookingController.js:30-33`) and atomically transitions in `dispatchService.js:242-304`. Reject is route/controller lines `28` and `35-40`, then `dispatchService.js:477-489` advances to another eligible candidate or ends as rejected.

8. **User update.** Lifecycle events are emitted in `dispatchService.js:460-472` / `bookingController.js:43-60` to booking, user, driver, hospital and admin rooms via `realtimeEvents.js:30-50`. `BookingDetailsPage.jsx:66-91` consumes status events; `useBookingTracking.js:120-153` polls authorized booking/location endpoints every 10 seconds when Socket.IO is unavailable.

Additional integration defect: `backend/src/services/ambulanceService.js:101-123` searches active/READY/AVAILABLE ambulances and requires a recent Location, but its aggregation does not match Hospital `approvalStatus: APPROVED` and `isActive: true` before returning the joined hospital. Booking creation later rejects an unapproved operator (`bookingService.js:116-126`), so discovery can show inventory that cannot be booked.

## 5. Why Hospital data goes missing

The current code intentionally hides some Hospital documents:

- Anonymous/public `GET /api/hospitals` builds `approvalStatus: APPROVED` and `isActive: true` criteria (`backend/src/services/hospitalService.js:81-104`). `GET /api/hospitals/:hospitalId` also returns 404 unless both conditions hold (`hospitalService.js:139-146`). Pending, rejected, suspended, or inactive rows therefore do not appear to the Homepage.
- A HOSPITAL user is restricted to `ownerUser: user._id` (`hospitalService.js:97-100`), not the public directory. An ADMIN sees all rows unless an explicit approval/active filter is sent (`:94-100`).
- The seed claims 14 approved/active and 2 pending records (`backend/src/scripts/seedPuneHospitals.js:1-6`); the two pending rows are deliberately not public. The seed uses `approvalStatus` and `isActive` fields (`:309-325`), matching the model.
- Homepage and booking pages call `GET /hospitals` without approval filters (`frontend/src/pages/public/Homepage.jsx:63-78`, `frontend/src/pages/patient/BookingPage.jsx:51-61`), so the server's public filter is the decisive filter. The frontend does not silently discard returned hospitals.
- Hospital dashboard uses `listHospitals({ limit: 10 })` (`frontend/src/pages/hospital/HospitalDashboardPage.jsx:24-33`), and the server scopes the result to the logged-in owner. A HOSPITAL account with no linked Hospital will see no row by design.

Database connection check: the only application connection is `mongoose.connect(environment.mongoUri)` in `backend/src/config/db.js:4-19`, and `MONGODB_URI` is loaded in `backend/src/config/environment.js:9`. I did not inspect or connect to the configured URI and did not run read-only counts because the repository does not prove that the configured database is a separate audit/test database. Actual counts, legacy documents using old field names, and index state are therefore **Unverified**. The strongest code-level explanation is approval/active/owner filtering, plus the separate unapproved-operator leak in ambulance search above.

## 6. Leaflet, location, reconnection, polling, routing and ETA gaps

- Leaflet rendering, marker fit, resize handling and manual map pickup selection exist in `frontend/src/components/map/AmbulanceMap.jsx:13-100` and `LiveTrackingMap.jsx:61-130`.
- Driver GPS is read, throttled client-side, sent by Socket.IO when connected and falls back to `POST /api/tracking/location` in `frontend/src/hooks/useDriverLocationSharing.js:42-96`. Server authorization, coordinate validation, assignment checks, server timestamps and rate limiting are in `backend/src/sockets/trackingSocket.js:134-210` and `trackingService.js:49-76`.
- Reconnection re-joins booking rooms (`useBookingTracking.js:18-107`), and fallback polling fetches booking/location every 10 seconds (`:120-153`). Gaps: no browser test proves reconnect/rejoin, polling can make two requests per interval, and there is no durable client queue for updates lost during an outage.
- Staleness is calculated from `LOCATION_STALE_AFTER_MS` (`trackingService.js:37-45`, `frontend/src/utils/geo.js:41-46`). `emitStaleEvent` exists (`realtimeEvents.js:121-127`) but no periodic server stale broadcaster was found; a client may only learn stale state from a snapshot or local clock until another event arrives.
- Routing/ETA are optional. `frontend/src/utils/geo.js:64-90` calls an OSRM-compatible endpoint only when `VITE_ROUTING_API_URL` is configured. Otherwise `BookingDetailsPage.jsx:119-138` uses straight-line distance and explicitly has no road ETA. There is no backend ETA service, traffic model, route retry policy, or server-side ETA contract.
- Geocoding is optional and manual coordinates/map selection are the fallback (`geo.js:93-121`, `BookingPage.jsx:142-167`). Tile provider policy/availability is also environment-dependent. All actual map/GPS/routing behavior is **Unverified** at runtime.

## 7. Security and permission findings

Positive controls: passwords are bcrypt-hashed and private (`backend/src/models/User.js:15-35`); JWT/cookie authentication checks active status and password changes (`authMiddleware.js:17-35`); role middleware is used on sensitive routes; validation uses exact request-field checks; booking, hospital, tracking and socket access include service-level ownership checks; targeted dispatch rooms avoid broadcasting offers to unrelated Drivers; origin protection covers booking, hospital and ambulance mutations.

Gaps and risks:

1. Cookie-authenticated mutations are not consistently protected against CSRF. `backend/src/routes/userRoutes.js:9-11`, `driverRoutes.js:18-20`, and `adminRoutes.js:19-23` have PATCH mutations without `originProtection`, while the cookie is sent as an HttpOnly SameSite=Lax cookie (`backend/src/controllers/authController.js:5-21`). Add origin protection or an equivalent CSRF control to every cookie-authenticated mutation.
2. Logout only clears the browser cookie (`authController.js:36-39`); bearer JWTs remain valid until expiry or password change. Add token revocation/session versioning if immediate logout is required.
3. Socket authorization is strong for current rooms, but socket authentication does not separately check `isVerified` (`backend/src/sockets/socket.js:31-36`); the REST auth path also permits active non-patient roles by provisioning policy. Confirm the intended verification policy for Driver/Hospital/Admin sockets.
4. The in-process rate limiter (`backend/src/middleware/rateLimitMiddleware.js:4-30`) is not shared across multiple backend instances and has no proxy/trusted-IP configuration shown. Production horizontal scaling needs a shared store and proxy-aware limits.
5. `backend/src/services/adminService.js:18-25` returns user email and phone to ADMIN clients. This may be intended, but it is broad personal-data access; document/admin-scope it and audit access if required.
6. `backend/src/services/ambulanceService.js:101-123` should enforce approved/active operator Hospital in the public search pipeline; otherwise not-yet-approved inventory metadata can be exposed and displayed.
7. `EMAIL_SERVICE_TOKEN`, JWT and database credentials are configuration secrets. The audit found only names, not values. Production HTTPS, CORS origin, secret rotation and email-provider configuration remain **Unverified**.
8. Empty `AuditLog`, `Feedback`, `Notification` and `Payment` models/routes mean security-relevant administrative actions and operational notifications are not durably audited.

## 8. Ordered fix plan

1. **Make the booking contract choose an eligible candidate server-side.** Change `backend/src/services/bookingService.js`, `backend/src/services/matchingService.js`, `backend/src/controllers/bookingController.js`, `backend/src/validators/bookingValidator.js`, and related `backend/src/tests/booking.test.js`. The API should either accept a server-ranked candidate or clearly separate search preference from reservation, and must never rely on a stale client-selected driver.
2. **Fix public ambulance Hospital filtering.** Change `backend/src/services/ambulanceService.js` and `backend/src/tests/hospitalAmbulanceHttp.test.js` to require an active, approved operator Hospital in the aggregation and test pending/suspended cases.
3. **Define and verify the Hospital data contract.** Change `backend/src/services/hospitalService.js`, `backend/src/controllers/hospitalController.js`, `frontend/src/pages/public/Homepage.jsx`, `frontend/src/pages/patient/BookingPage.jsx`, and `frontend/src/pages/admin/AdminDashboardPage.jsx`. Keep public approved/active filtering, but make admin/pending states explicit in the admin API/UI and show a clear empty-state reason for an unlinked Hospital account.
4. **Close CSRF gaps on cookie-authenticated writes.** Change `backend/src/routes/userRoutes.js`, `backend/src/routes/driverRoutes.js`, and `backend/src/routes/adminRoutes.js`; add/update security tests in `backend/src/tests/authSecurity.test.js` and relevant HTTP tests.
5. **Add session revocation and clarify socket verification.** Change `backend/src/models/User.js`, `backend/src/services/authService.js`, `backend/src/middleware/authMiddleware.js`, `backend/src/sockets/socket.js`, and `backend/src/tests/authSecurity.test.js`.
6. **Make stale tracking and delivery behavior explicit.** Change `backend/src/jobs/bookingCleanup.js`, `backend/src/services/trackingService.js`, `backend/src/sockets/realtimeEvents.js`, `frontend/src/hooks/useBookingTracking.js`, and `frontend/src/context/SocketContext.jsx`. Add a server-side stale sweep or a documented client-only policy, reconnect backoff/queue behavior, and one coherent polling request path.
7. **Add a real isolated integration environment before running tests.** Change `backend/src/tests/setupEnv.cjs`, add a dedicated test bootstrap/teardown and test-only database name/URI handling, and update `backend/src/tests` plus `frontend/playwright.config.js`. The harness must fail closed if the URI is production-like or not explicitly test-scoped; only after that should backend/E2E tests be run.
8. **Implement routing/ETA as an explicit optional capability.** Change `frontend/src/utils/geo.js`, `frontend/src/pages/patient/BookingDetailsPage.jsx`, `frontend/src/components/map/LiveTrackingMap.jsx`, and environment documentation. Keep honest “unavailable” states unless a configured routing provider returns a route and duration.
9. **Add missing operational modules after the core path is proven.** Change `backend/src/models/AuditLog.js`, `Feedback.js`, `Notification.js`, `Payment.js`, their route/controller/service files, and the corresponding frontend dashboard/page files. Add least-privilege tests and audit events for approvals, dispatch, cancellation and status changes.

## Verification summary

This is a source audit, not a runtime certification. No test, build, server, seed script, database query, browser journey, email delivery, live Socket.IO session, GPS update, map tile request, route request, or ETA calculation was executed. All such behavior is **Unverified**. The only safe conclusion about database contents is that the code would hide non-approved/inactive Hospitals from public queries; actual missing-row counts and legacy data remain unknown.
