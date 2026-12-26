# MyAmbulance Project Audit

Audit date: 2026-12-25  
Scope: source inspection, package inspection, automated tests, production build, backend startup, health/API smoke checks, and local MongoDB topology check. No application source files or database records were changed. No secrets, tokens, passwords, or personal records are included in this report.

## 1. Executive summary

MyAmbulance is a sound early-stage academic scaffold, not yet a complete ambulance booking and tracking system.

The strongest implemented areas are:

- User authentication, password hashing, JWT/cookie session handling, email-verification and password-reset API flows.
- Protected user profile read/update.
- Hospital directory and hospital management API foundations.
- Ambulance management API foundations, including status, availability and nearby search.
- Booking lifecycle service logic with validation, authorization, transactions, idempotency and active-booking constraints.
- Backend automated tests and a successful frontend production build.

The main submission blocker is integration. The frontend has no booking creation, booking history, booking detail, cancellation, driver dispatch, trip management, or live tracking experience. User, Driver, Hospital and Admin dashboards currently render a `TemporaryDashboard`. Driver/admin/tracking/notification/payment/feedback routes are empty or not mounted. Socket.IO is initialized, but no authenticated event flow is implemented.

The honest overall estimate is:

- Implementation completion: **about 40%** of the requested project scope.
- Verified functional completion: **about 24%** of the requested scope.
- Existing navigable frontend page routes: **18**, excluding the `/login` redirect.
- Unique route-backed page components: **13**.
- Page component files including the unused `LandingPage`: **14**.
- Minimum additional page routes for a consolidated academic MVP: **4**. Existing dashboard routes need substantial implementation even when no new route is required.

The backend test suite passed 12 suites and 103 tests. The frontend build passed. A live backend startup connected to database `myambulance`; `/health` returned HTTP 200; a public hospital request returned HTTP 200; and MongoDB reported a primary. These checks do not prove browser journeys, real multi-user dispatch, real socket tracking, email delivery, or production deployment readiness.

## 2. Actual technology stack

### Root and backend

- Node.js, ECMAScript modules.
- Express 4.21.x.
- Mongoose 9.13.x.
- MongoDB connection via environment-driven configuration.
- JWT and bcryptjs authentication.
- express-validator input validation.
- CORS and express-rate-limit.
- Socket.IO 4.8.x initialized but not functionally wired.
- Jest 30.4.x backend test runner.
- Nodemon development server.

### Frontend

- React 18.3.x.
- Vite 6.x.
- React Router DOM 7.x, using the compatible `Routes`/`Route` APIs present in the codebase.
- Axios.
- Tailwind CSS 4 with the Vite plugin, plus project CSS.
- Leaflet and React Leaflet dependencies; the current routed experience does not use a functional tracking map.
- Socket.IO Client dependency; no completed frontend tracking flow.
- Recharts and Lucide React dependencies.

### Project structure

```text
backend/src/
  config/        environment, database and CORS
  controllers/   HTTP controllers
  jobs/          booking cleanup job
  middleware/    auth, roles, validation, rate limiting and errors
  models/        Mongoose schemas
  routes/        feature routers
  services/      business logic
  sockets/       Socket.IO initialization/stubs
  tests/         Jest tests
  validators/    request validators
frontend/src/
  components/    reusable UI, map and dashboard pieces
  context/       authentication and socket contexts
  layouts/       public/auth/role layouts
  pages/         routed page components
  routes/        React Router configuration
  services/      Axios and auth services
  styles/        global CSS
```

## 3. Module-wise implementation status

Percentages are rubric estimates based on requested capabilities, not a count of files. A file or route receives no full credit merely for existing.

| Module | Implementation | Testing | Completion % | Remaining work |
|---|---|---|---:|---|
| 1. Authentication and authorization | Substantial auth API and protected routes | Backend auth tests pass; email delivery not verified | 75% | Verify real email flows, add token revocation strategy, test all roles end to end |
| 2. User/profile management | User profile is connected; Driver/Hospital profiles are mostly schema/API foundations | Profile/auth coverage exists; role profile journeys not tested | 35% | Add emergency contact, driver qualifications, hospital/operator profile workflows and verification UI |
| 3. Ambulance management | CRUD/status/availability/search APIs exist | API/service tests pass; no browser management test | 60% | Add UI, approval screens, assignment, equipment editing and operational ownership workflow |
| 4. Location/map integration | GeoJSON models, distance search and map dependency exist | No real GPS/map journey tested | 20% | Add GPS ingestion, manual map selection, map rendering, freshness/ETA and failure handling |
| 5. Booking/emergency requests | Backend lifecycle is substantive | Mocked/unit-oriented coverage; no real frontend workflow | 55% | Connect search-to-book UI, pickup/destination/requirements, confirmation, history, details and cancellation |
| 6. Matching/allocation | Nearby search and booking reservation logic exist | No real driver offer/acceptance/reassignment test | 30% | Implement driver offers, ranking, ETA, timeout, rejection and reassignment |
| 7. Driver dashboard/trips | Route and placeholder only | Not tested | 10% | Incoming requests, accept/reject, arrived, onboard, navigation, complete and cancellation reasons |
| 8. Real-time tracking/notifications | Socket initialization and models/services are stubs | Not tested | 10% | Authenticated rooms/events, GPS updates, status sync, ETA, notifications and reconnect fallback |
| 9. Admin dashboard | Route and placeholder only; admin router is empty/unmounted | Not tested | 10% | User/provider/ambulance/booking operations, manual allocation, complaints and reports |
| 10. Hospital management | Hospital API, approval and directory exist | API tests pass; dashboard is placeholder | 50% | Hospital UI, facilities/services management, relevant booking view and referral coordination |
| 11. Billing/payments | Payment service/model/routes are placeholders | Not tested | 5% | Optional for MVP; add fare estimate/receipt/status only after core booking is stable |
| 12. Reports/analytics/audit logs | Analytics service/chart component exist; audit model is empty | Not tested | 10% | Operational metrics, admin reports and persisted audit events |
| 13. Security/reliability | Good baseline validation, roles, rate limits and ownership checks | Security tests pass in backend; live/browser resilience not tested | 55% | Socket authorization, token revocation, rate-limit review, GPS/network failure paths and production config review |
| 14. Testing/deployment | Backend test command and frontend build work | 12 suites/103 tests and build pass; no frontend/E2E suite | 40% | Real Mongo integration tests, Playwright journeys, mobile checks, deployment runbook and observability |

## 4. Frontend page inventory

Counting method: a page is an actual navigable route. A modal, tab, layout, reusable component or repeated use of the same page component is not counted as a separate page. `/login` is a redirect, not a page. The `LandingPage` file is not routed.

| No. | Page name | User role | Route | Exists? | Functional? | Backend connected? | Remaining work |
|---:|---|---|---|---|---|---|---|
| 1 | Homepage / discovery | Public | `/` | Yes | Partial | Yes: hospitals and nearby search | Connect booking flow; map and search criteria need completion |
| 2 | User login | Public/User | `/login/user` | Yes | Yes, email/config caveat | Yes | Verify real session and verification behavior |
| 3 | Driver login | Public/Driver | `/login/driver` | Yes | Yes, provisioning-dependent | Yes | Add driver provisioning and verification |
| 4 | Admin login | Public/Admin | `/login/admin` | Yes | Yes, provisioning-dependent | Yes | Add real admin operational surface |
| 5 | Registration | Public | `/register` | Yes | Yes for public PATIENT registration | Yes | UI uses registration role policy; add post-registration journey coverage |
| 6 | Verify email | Public/User | `/verify-email` | Yes | Implemented; delivery blocked if provider unavailable | Yes | Test with configured provider |
| 7 | Forgot password | Public/User | `/forgot-password` | Yes | Implemented; delivery not verified | Yes | Test provider and expiry journey |
| 8 | Reset password | Public/User | `/reset-password` | Yes | Implemented; delivery not verified | Yes | Test real token link |
| 9 | User dashboard | User | `/patient` | Yes | No: temporary placeholder | No | Replace with search/booking/status workspace |
| 10 | User profile | User | `/patient/profile` | Yes | Yes for name/phone profile | Yes | Add emergency contact and richer account fields |
| 11 | Driver dashboard | Driver | `/driver` | Yes | No: temporary placeholder | No | Add request and trip management |
| 12 | Driver profile | Driver | `/driver/profile` | Yes | Partial/shared profile only | Yes | Add qualifications, licence and verification |
| 13 | Hospital dashboard | Hospital | `/hospital` | Yes | No: temporary placeholder | No | Add hospital operations and relevant bookings |
| 14 | Hospital profile | Hospital | `/hospital/profile` | Yes | Partial/shared profile only | Yes | Add facility/service/address management |
| 15 | Admin dashboard | Admin | `/admin` | Yes | No: temporary placeholder | No | Add management, approval, allocation and reports |
| 16 | Admin profile | Admin | `/admin/profile` | Yes | Partial/shared profile only | Yes | Add admin-specific account controls if required |
| 17 | Not found | Public | `/404` | Yes | Yes | No | None required for MVP |
| 18 | Unauthorized | Public | `/unauthorized` | Yes | Yes | No | None required for MVP |

### Page totals

- **TOTAL EXISTING NAVIGABLE PAGE ROUTES: 18**.
- **TOTAL UNIQUE ROUTE-BACKED PAGE COMPONENTS: 13**. Login is one component used by three routes; profile is one component used by four role routes.
- **TOTAL PAGE COMPONENT FILES: 14**, including unused `frontend/src/pages/public/LandingPage.jsx`.
- **TOTAL FUNCTIONAL PAGE ROUTES: 13**, limited to auth, profile, utility pages and the narrow discovery behavior. Email-dependent pages are only functionally verified as API/UI code, not with a live email provider.
- **TOTAL PARTIALLY FUNCTIONAL PAGE ROUTES: 1**: Homepage/discovery.
- **TOTAL PLACEHOLDER PAGE ROUTES: 4**: User, Driver, Hospital and Admin dashboards.
- **TOTAL MISSING PAGE ROUTES FOR A CONSOLIDATED MVP: 4**: a booking form/selection page, booking history, booking detail/tracking, and a driver request/trip detail page. Existing dashboards can be upgraded in place rather than duplicated.
- **TOTAL PAGES REQUIRED FOR THE MINIMUM CONSOLIDATED MVP: 22 route entries**: the 18 existing routes plus those 4 missing routes. This count deliberately does not create separate optional pages for every admin, hospital or ambulance tab.

Missing or incomplete capabilities are larger than the page count suggests because the four existing dashboard routes are shells, not completed workflows.

### Route/component observations

- `LandingPage.jsx` is not connected to React Router.
- `AmbulanceMap.jsx`, `AnalyticsChart.jsx`, `useApi.js` and several dashboard/layout helpers are not evidence of completed user workflows.
- Homepage buttons and criteria controls operate locally, but the page explicitly states that booking is not connected.
- The project uses the existing `PATIENT` role in API/security paths while presenting “User” in new user-facing copy; preserve this compatibility choice.

## 5. Backend API inventory

`backend/src/app.js` mounts only auth, users, hospitals, ambulances and bookings. The following is the actual mounted API inventory.

| API endpoint | Method | Purpose | Authentication | Role | Working? |
|---|---|---|---|---|---|
| `/health` | GET | Service health | None | Any | Yes; smoke-tested 200 |
| `/api/auth/register` | POST | Public User registration | None | Public | Yes; tests pass |
| `/api/auth/login` | POST | Login/session issuance | None | Public | Yes; tests pass |
| `/api/auth/logout` | POST | Clear session cookie | None | Any | Yes; no bearer revocation |
| `/api/auth/me` | GET | Current authenticated user | JWT/cookie | Any authenticated | Yes; tests pass |
| `/api/auth/forgot-password` | POST | Request reset email | None | Public | Implemented; provider not verified |
| `/api/auth/reset-password` | POST | Reset password | Reset token | Public token | Implemented; provider journey not verified |
| `/api/auth/verify-email` | POST | Verify email token | None | Public token | Implemented; provider journey not verified |
| `/api/auth/resend-verification` | POST | Resend verification | None | Public | Implemented; provider not verified |
| `/api/users/me` | GET | Read profile | JWT/cookie | Any authenticated | Yes; frontend connected |
| `/api/users/me` | PATCH | Update profile | JWT/cookie | Any authenticated | Yes for current fields |
| `/api/hospitals` | GET | List/search public hospitals | Optional auth | Public/authenticated | Yes; smoke-tested 200 |
| `/api/hospitals` | POST | Create hospital | JWT/cookie | HOSPITAL, ADMIN | Implemented and tested |
| `/api/hospitals/:hospitalId` | GET | Hospital detail | Optional auth | Public/authenticated | Implemented and tested |
| `/api/hospitals/:hospitalId` | PATCH | Update hospital | JWT/cookie | HOSPITAL, ADMIN | Implemented and tested |
| `/api/hospitals/:hospitalId/approval` | PATCH | Approve/reject hospital | JWT/cookie | ADMIN | Implemented; no admin UI |
| `/api/ambulances` | GET | List ambulances | Optional auth | Public/authenticated | Implemented and tested |
| `/api/ambulances/search` | GET | Nearby/filter search | None | Public | Implemented; invalid no-parameter request returns 400 |
| `/api/ambulances` | POST | Register ambulance | JWT/cookie | HOSPITAL, ADMIN | Implemented and tested |
| `/api/ambulances/:ambulanceId` | GET | Ambulance detail | Optional auth | Public/authenticated | Implemented and tested |
| `/api/ambulances/:ambulanceId` | PATCH | Update ambulance | JWT/cookie | HOSPITAL, ADMIN | Implemented and tested |
| `/api/ambulances/:ambulanceId/status` | PATCH | Operational status | JWT/cookie | HOSPITAL, ADMIN | Implemented and tested |
| `/api/ambulances/:ambulanceId/availability` | PATCH | Availability state | JWT/cookie | HOSPITAL, ADMIN, DRIVER | Implemented; driver assignment path missing |
| `/api/ambulances/:ambulanceId` | DELETE | Deactivate ambulance | JWT/cookie | HOSPITAL, ADMIN | Implemented and tested |
| `/api/bookings` | POST | Create booking | JWT/cookie | PATIENT | Implemented; no frontend caller |
| `/api/bookings` | GET | Role-scoped booking list | JWT/cookie | PATIENT, DRIVER, HOSPITAL, ADMIN | Implemented; no frontend caller |
| `/api/bookings/:bookingId` | GET | Booking detail | JWT/cookie | PATIENT, DRIVER, HOSPITAL, ADMIN | Implemented; no frontend caller |
| `/api/bookings/:bookingId/accept` | PATCH | Driver accepts booking | JWT/cookie | DRIVER | Implemented; no driver route/UI |
| `/api/bookings/:bookingId/status` | PATCH | Trip/status transition | JWT/cookie | DRIVER, HOSPITAL, ADMIN | Implemented; no driver/hospital UI |
| `/api/bookings/:bookingId/cancel` | PATCH | Cancel booking | JWT/cookie | PATIENT, ADMIN | Implemented; no frontend caller |

### Unmounted or empty backend modules

These modules exist as files but do not provide a working API surface:

- `driverRoutes.js`: empty router.
- `patientRoutes.js`: empty router and not mounted.
- `adminRoutes.js`: empty router and not mounted.
- `trackingRoutes.js`: empty router and not mounted.
- `paymentRoutes.js`: empty router and not mounted.
- `notificationRoutes.js`: empty router and not mounted.
- `feedbackRoutes.js`: empty router and not mounted.

The frontend currently calls only auth, users, hospitals and ambulance search APIs. No frontend API call exists for the booking routes despite the backend having them.

## 6. Database and schema audit

### Connection verification

- Backend startup connected successfully and reported database `myambulance`.
- MongoDB Windows service was running.
- MongoDB shell reported a valid replica-set primary.
- Existing data was not enumerated, modified, reset or deleted.
- Environment values and secrets were not printed.

### Models

| Model | Status | Findings |
|---|---|---|
| User | Functional | Roles, activation/email verification fields, password hashing, token fields, timestamps and uniqueness are present. |
| Driver | Schema foundation | User reference, licence verification, ambulance reference and employment status exist; no usable driver API/workflow. |
| Ambulance | Functional schema/API foundation | Category, facilities, hospital/driver refs, operational status, availability, indexes and ownership checks exist. |
| Hospital | Functional schema/API foundation | Owner, address/contact, location, services/facilities, approval and activation fields exist. |
| Booking | Functional schema/service foundation | User/ambulance/driver/hospital refs, pickup GeoJSON, requirements, statuses, timestamps, idempotency and active-booking constraints exist. |
| Location | Functional schema foundation | GeoJSON, ambulance/driver/booking refs, history and 2dsphere indexes exist; ingestion/API delivery is missing. |
| Payment | Placeholder | Exports an empty object; no usable payment schema. |
| Notification | Placeholder | Exports an empty object; no usable notification persistence. |
| Feedback | Placeholder | Exports an empty object; no review/complaint workflow. |
| AuditLog | Placeholder | Exports an empty object; no administrative activity trail. |

Relationships in the core booking data model are present, but the operational paths that populate Driver, Location and assignment data are incomplete. Consequently, a valid schema does not yet guarantee a usable dispatch system.

## 7. End-to-end workflow test results

No Playwright or other browser E2E configuration was found, and no two-browser-context test was run. The results below are therefore evidence-based source/runtime findings, not claims of completed browser journeys.

| Workflow | Passed | Failed/missing | Status |
|---|---|---|---|
| User: register → verify → login → profile | Auth UI/API paths exist; backend tests pass; profile endpoint and page are connected | Real email delivery and browser journey not tested | PARTIALLY VERIFIED |
| User: find → select → book → confirm → track → history | Hospital and nearby ambulance discovery are connected | Booking UI, confirmation, tracking and history are absent | BLOCKED |
| Driver: login → request → accept → arrived → onboard → complete | Login route and backend accept/status routes exist | Driver dashboard, request delivery, location/navigation and trip UI are absent | BLOCKED |
| Admin: login → dashboard → manage → approve → assign | Login route and hospital approval/ambulance APIs exist | Admin router is empty/unmounted; dashboard is temporary; assignment UI/API is absent | BLOCKED |
| Hospital: login → dashboard → profile → relevant booking | Login route and hospital profile APIs exist | Hospital dashboard is temporary; relevant booking view is absent | BLOCKED |

### Checks actually run

- Backend: `npm test -- --runInBand` — **12 suites passed, 103 tests passed**.
- Frontend: `npm run build` — **passed; 1,725 modules transformed**.
- Backend startup: **passed**; connected to `myambulance` and listened on port 5000.
- `GET /health`: **HTTP 200**.
- `GET /api/hospitals?limit=1`: **HTTP 200**.
- `GET /api/ambulances/search` without required parameters: **HTTP 400**, consistent with request validation.
- MongoDB replica-set check: **primary present**.
- Frontend browser console, network waterfall, responsive desktop/mobile interaction and socket communication: **NOT VERIFIED**.
- Email delivery: **NOT VERIFIED/BLOCKED by external provider configuration**.
- Real MongoDB transaction behavior under concurrent booking requests: **NOT VERIFIED**; existing tests mock transaction behavior.

## 8. Confirmed bug and gap inventory

| ID | Finding | Severity | Affected module | Location | Reproduction/evidence | Suggested fix |
|---|---|---|---|---|---|---|
| BUG-001 | Frontend has no booking submission or booking lifecycle UI | Critical | 5 | `frontend/src/pages/public/Homepage.jsx`, `frontend/src/routes/AppRoutes.jsx` | Homepage says booking is not connected; no frontend call to `/api/bookings` | Build consolidated booking form/selection/confirmation flow and call existing API |
| BUG-002 | All role dashboards are temporary placeholders | Critical | 7, 9, 10 | `frontend/src/pages/*/*DashboardPage.jsx` | Each dashboard renders `TemporaryDashboard` | Implement role workflows in place, preserving existing routes |
| BUG-003 | Driver routes are empty | Critical | 6, 7 | `backend/src/routes/driverRoutes.js` | Router contains no endpoints | Add driver profile, request, assignment and location endpoints with ownership checks |
| BUG-004 | Admin routes are empty and not mounted | High | 9, 12 | `backend/src/routes/adminRoutes.js`, `backend/src/app.js` | No admin router mount; file exports empty router | Implement and mount admin endpoints, then add UI and authorization tests |
| BUG-005 | Tracking routes are empty/not mounted | Critical | 4, 8 | `backend/src/routes/trackingRoutes.js`, `backend/src/app.js` | Empty router; no location ingestion route | Add authenticated booking-scoped location read/write endpoints |
| BUG-006 | Socket tracking and notification registration are identity stubs | Critical | 8 | `backend/src/sockets/trackingSocket.js`, `notificationSocket.js` | Functions return `io` without handlers | Add authenticated connection, room authorization, events, disconnect and reconnect behavior |
| BUG-007 | Driver location/ambulance assignment workflow is missing | Critical | 4, 6 | Driver/tracking services and routes | Location schema exists but no supported ingestion path was found | Implement assignment and GPS update path; enforce driver/ambulance ownership |
| BUG-008 | Payment, notification, feedback and audit models are empty placeholders | Medium | 11, 12 | `backend/src/models/Payment.js`, `Notification.js`, `Feedback.js`, `AuditLog.js` | Each exports `{}` | Defer payments; implement notifications/audit for MVP operational visibility |
| BUG-009 | No frontend test or E2E script/configuration exists | High | 14 | `frontend/package.json` | Scripts contain only dev/build/preview | Add component/API and Playwright workflow tests |
| BUG-010 | `LandingPage.jsx` is orphaned | Low | Frontend structure | `frontend/src/pages/public/LandingPage.jsx` | No import in router | Remove only if approved, or route it intentionally; do not duplicate homepage |
| BUG-011 | Logout clears the cookie but does not revoke an already issued bearer token | Medium | 1, 13 | Auth implementation | Token-based sessions remain valid until expiry | Add token revocation/versioning if bearer tokens are supported in deployment |
| BUG-012 | Booking transaction tests do not prove live MongoDB concurrency behavior | High | 5, 14 | Booking tests/service | Existing suite mocks transaction sessions | Add a real replica-set integration suite for reservation/idempotency/release |

### Suspected or unverified issues (not confirmed bugs)

- Email verification and password reset may fail without an external email provider; the provider journey was not run.
- Mobile layout, browser console errors, failed network requests during interaction, and Leaflet behavior were not verified because no browser E2E setup was present.
- Production CORS, cookie, JWT and deployment settings require an environment-specific review; secret values were intentionally not inspected or reported.
- The public nearby search depends on fresh location documents. With no location ingestion workflow, real populated results may be unavailable even though the endpoint works.

## 9. Security and reliability findings

### Positive controls observed

- bcrypt password hashing.
- JWT middleware with cookie and bearer support.
- Role middleware and service-level ownership checks.
- Request validation and exact-field checks on key routes.
- API and auth rate limiting.
- Origin protection on state-changing routes.
- Generic password-reset/verification response patterns.
- Booking idempotency and active-booking constraints.
- Transaction-based booking writes designed for a replica set.
- JSON body size limit and centralized error handling.

### Required hardening

- Authenticate and authorize Socket.IO connections and every booking room/event.
- Add a clear bearer-token revocation/version strategy if bearer authentication remains supported.
- Add driver verification and assignment authorization before exposing dispatch controls.
- Add production CORS/cookie/JWT configuration verification to deployment checks.
- Add real MongoDB concurrency tests and failure recovery tests.
- Add duplicate booking, GPS denial, stale location, disconnected socket and network retry UI states.
- Add persisted audit events for administrative approvals, assignment and status changes.

## 10. Completion scores

### Implementation score

Using the module estimates above, the project is approximately **40% implemented** against the full requested scope. The backend foundation is materially ahead of the frontend and operational workflows.

### Verified functional score

Using only capabilities backed by automated tests, successful builds, runtime smoke checks or connected UI/API paths, the project is approximately **24% functionally verified**. This is lower because no browser E2E suite exists, real email delivery was not verified, and real socket/multi-session workflows are absent.

| Area | Implementation estimate | Verified functional estimate |
|---|---:|---:|
| Authentication/profile | 75% | 55% |
| Hospital/ambulance APIs | 58% | 43% |
| Booking backend | 55% | 30% |
| Frontend operational workflows | 15% | 8% |
| Tracking/dispatch/notifications | 10% | 0% |
| Admin/reports | 10% | 0% |
| Testing/deployment readiness | 40% | 35% |
| Overall project | **40%** | **24%** |

## 11. Prioritized development roadmap

| Task ID | Task | Module | Files/areas affected | Dependencies | Priority | Effort | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| P1-01 | Lock down runtime configuration and real Mongo integration tests | 5, 13, 14 | `config/*`, booking tests/service | Local replica set | P1 | 1–2 days | Concurrent booking/idempotency/release tests pass against `myambulance` test data without destructive setup |
| P1-02 | Implement driver profile, verification and ambulance assignment | 2, 3, 6, 7 | driver routes/controller/service, Driver/Ambulance | P1-01 data rules | P1 | 2–3 days | Authorized verified driver can see only assigned/requested work and update availability |
| P1-03 | Implement location ingestion and freshness handling | 4, 8 | tracking routes/controller/service, Location | P1-02 assignment | P1 | 1–2 days | Driver location updates persist with ownership/freshness validation; stale/GPS-denied paths are safe |
| P1-04 | Build User booking flow | 5, 6 | patient pages, booking service/API client, routes | P1-01; hospital/ambulance APIs | P1 | 2–3 days | User selects pickup, hospital, category/facilities, submits once, receives booking ID/status |
| P1-05 | Build booking history/detail/cancel/tracking view | 5, 8 | user pages, map, socket context | P1-03, P1-04 | P1 | 2–3 days | User sees scoped bookings, status, ambulance position/ETA when available, and can cancel valid bookings |
| P2-01 | Implement driver dashboard and trip state machine UI | 7 | driver dashboard/components/services | P1-02, P1-04 | P2 | 2–3 days | Driver receives/accepts/rejects request and progresses arrived/onboard/completed states |
| P2-02 | Implement authenticated Socket.IO tracking/status events | 8 | `sockets/*`, frontend socket context/map | P1-03, P1-05 | P2 | 2–3 days | Separate User/Driver sessions receive only authorized booking updates; reconnect/poll fallback works |
| P2-03 | Complete hospital dashboard | 10 | hospital dashboard/pages/services | P1-02, existing hospital APIs | P2 | 1–2 days | Hospital edits profile, manages ambulances and sees relevant bookings |
| P2-04 | Implement admin API/UI | 9, 12 | admin routes/controller/services/dashboard | P1-02, P2-03 | P2 | 3–4 days | Admin approves providers/ambulances, views users/bookings and performs authorized allocation |
| P2-05 | Add notifications and audit events | 8, 12, 13 | models/routes/services/sockets | P2-02, P2-04 | P2 | 2 days | Booking and approval events are persisted/emitted with read state and audit actor |
| P3-01 | Add frontend/API/E2E tests and responsive verification | 14 | frontend scripts, test setup, Playwright | P1/P2 workflows | P3 | 2–4 days | Desktop 1440px and mobile 390px workflows pass for User, Driver and Admin |
| P3-02 | Add MVP fare estimate/receipt only if required | 11 | booking/payment service/UI | Stable booking lifecycle | P3 | 1–2 days | Fare is deterministic and receipt/status are visible; no gateway required for MVP |
| P3-03 | Add reports/analytics | 12 | admin dashboard, analytics service/chart | Completed booking data | P3 | 1–2 days | Total/completed/cancelled/utilization/cancellation metrics match database queries |

### Tasks suitable for parallel implementation

After P1-01 establishes the data and authorization contract, these can be developed in parallel with separate ownership:

- User booking/history UI (P1-04/P1-05).
- Driver dashboard UI and trip-state presentation (P2-01).
- Hospital dashboard UI (P2-03).
- Admin dashboard presentation while admin API endpoints are being finalized (P2-04, coordinated contracts).
- Frontend test harness and responsive test fixtures (P3-01).

Tracking socket work and driver location ingestion should share a single event/payload contract. Notifications and audit logging should share the booking status event definitions.

### Tasks requiring sequential implementation

1. Verify transaction-capable MongoDB and booking invariants before relying on reservation behavior.
2. Define Driver/Ambulance assignment and ownership rules before accepting location updates.
3. Implement location ingestion before live tracking/ETA UI.
4. Connect the User booking flow before testing driver requests and trip transitions.
5. Implement authenticated socket rooms before exposing live location to users.
6. Stabilize core workflows before optional payment, advanced analytics or public content pages.

## 12. Recommended final submission scope

For the shortest credible academic MVP, submit a complete, demonstrable path with:

1. User registration/login/profile.
2. Hospital directory and ambulance search.
3. User booking creation with pickup, destination hospital, ambulance category/facilities and confirmation ID.
4. Backend allocation to a verified/assigned driver.
5. Driver accept/reject and trip status progression.
6. User booking history/detail/cancel.
7. Map/location display with a safe polling fallback if Socket.IO cannot be completed in time.
8. Hospital view of relevant bookings.
9. Admin approval and booking/ambulance oversight.
10. Automated backend tests plus one browser journey per role.

Defer online payments, rich reporting, complaints, feedback and separate public marketing pages until the core booking path works end to end.

## 13. Final answers

- **How much is actually complete?** Approximately 40% implemented; approximately 24% verified functional against the full requested scope.
- **What percentage is functionally working?** Approximately 24% verified. Auth/profile, discovery APIs, core management APIs and booking backend logic work in their tested scope; the complete user-visible workflow does not.
- **How many frontend pages exist?** 18 navigable page routes, 13 unique routed page components, and 14 page component files including one unused file.
- **How many pages are still required?** Four additional routes are sufficient for a consolidated MVP, but the four existing role dashboards also require major implementation. A feature count is therefore more meaningful than adding many pages.
- **Which modules are complete?** No full module is complete across implementation and end-to-end verification. Authentication is the closest; the backend portions of hospital, ambulance and booking management are substantially implemented.
- **Which modules are incomplete?** Location/maps, matching/allocation, driver operations, real-time tracking/notifications, admin operations, hospital UI, payments, reports/audit and browser/deployment testing.
- **Ten most important remaining tasks:** real booking integration; driver provisioning/verification; ambulance assignment; location ingestion; User history/detail/cancel; driver accept/trip state UI; authenticated tracking; hospital dashboard; admin approval/allocation; real integration/E2E testing.
- **What can be developed in parallel?** User booking UI, driver dashboard UI, hospital dashboard UI, admin presentation and frontend test scaffolding after the shared contracts are fixed.
- **What must be fixed before demonstration?** Booking creation, driver acceptance, status progression, at least a safe tracking fallback, role dashboards, authorization checks, and a repeatable seeded/demo-data procedure.
- **Shortest realistic path to submission:** validate booking transactions, implement assignment/location, connect the User booking flow, complete Driver trip flow, add polling-based tracking if sockets remain unfinished, then add Hospital/Admin minimum screens and browser tests.

## 14. Audit conclusion

The project should not be presented as a complete live ambulance tracking product yet. It can become a strong college submission without a rewrite: preserve the existing auth, hospital, ambulance and booking foundations, then prioritize the missing integration and operational workflow in the order above. The current repository is a usable backend foundation plus a partially connected frontend, with the central end-to-end experience still to be built.
