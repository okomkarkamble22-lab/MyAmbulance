# MyAmbulance Frontend Integration Report

Date: 2026-12-25  
Scope: frontend integration against the existing backend, plus narrowly scoped backend additions where the audited backend had no endpoint. No database collections or records were reset, deleted or overwritten. No secrets are included.

## 1. Outcome

The frontend now has a real User booking flow and connected role dashboards:

- User dashboard loads real booking counts and records.
- User booking page uses browser/manual coordinates, the real hospital directory, real nearby ambulance search, backend facilities/categories, and the real booking API.
- Booking history and booking detail pages use real booking endpoints.
- Booking detail polls the new authorized location endpoint; it does not simulate coordinates.
- Driver dashboard loads the Driver profile, assigned ambulance and assigned booking queue, and supports accept/reject/arrived/onboard/completed transitions.
- Hospital dashboard loads the owned Hospital, fleet and relevant bookings and supports profile updates.
- Admin dashboard loads real overview counts, users, Driver verification records, Hospital approvals, ambulances and bookings.
- Existing authentication and role-protected routing were preserved.

The complete backend did not expose Socket.IO event names, room rules or payload contracts. Therefore, the frontend does not invent socket events. Tracking uses an authorized 10-second HTTP polling fallback, and the page clearly communicates that limitation.

## 2. Backend API integration reference

All existing API response envelopes use:

```json
{ "success": true, "message": "...", "data": { "...": "..." } }
```

| Feature | API endpoint | Method | Required role | Request fields | Frontend use |
|---|---|---:|---|---|---|
| Register User | `/api/auth/register` | POST | Public | `name`, `email`, `phone`, `password` | Existing Register page |
| Login | `/api/auth/login` | POST | Public | `email` or phone, `password`, `accountType` | Existing Login page |
| Current User | `/api/auth/me` | GET | Authenticated | None | `AuthContext` |
| Logout | `/api/auth/logout` | POST | Any | None | `AuthContext` |
| Verify email | `/api/auth/verify-email` | POST | Public token | `token` | Existing Verify page |
| Resend verification | `/api/auth/resend-verification` | POST | Public | `email` | Existing auth UI |
| Forgot password | `/api/auth/forgot-password` | POST | Public | `email` | Existing Forgot page |
| Reset password | `/api/auth/reset-password` | POST | Public token | `token`, `password` | Existing Reset page |
| User profile | `/api/users/me` | GET/PATCH | Authenticated | `name`, `phone`, `profileImage` | Existing Profile page |
| Hospital directory | `/api/hospitals` | GET | Public / scoped auth | `name`, `city`, `limit`, paging | Homepage, Booking, Hospital/Admin |
| Hospital detail/update | `/api/hospitals/:hospitalId` | GET/PATCH | Owner/Admin for update | Backend hospital update fields | Hospital dashboard |
| Hospital approval | `/api/hospitals/:hospitalId/approval` | PATCH | ADMIN | `approvalStatus` | Admin dashboard |
| Ambulance search | `/api/ambulances/search` | GET | Public | `latitude`, `longitude`, optional `category`, `facility`, `hospitalId` | Homepage and Booking page |
| Ambulance list | `/api/ambulances` | GET | Public / scoped auth | filters and paging | Hospital/Admin dashboards |
| Ambulance update | `/api/ambulances/:ambulanceId` | PATCH | HOSPITAL/ADMIN | Existing ambulance update fields | Service available; admin assignment UI remains limited |
| Create booking | `/api/bookings` | POST | PATIENT | `ambulanceId`, `destinationHospitalId`, `pickup.description`, `pickup.latitude`, `pickup.longitude`, `requestedCategory`, `requiredFacilities`; `Idempotency-Key` header | Booking page |
| Booking list | `/api/bookings` | GET | PATIENT/DRIVER/HOSPITAL/ADMIN | `page`, `limit` | All role dashboards/history |
| Booking detail | `/api/bookings/:bookingId` | GET | Scoped role | None | Booking detail page |
| Accept booking | `/api/bookings/:bookingId/accept` | PATCH | DRIVER | Empty body | Driver dashboard |
| Reject booking | `/api/bookings/:bookingId/reject` | PATCH | DRIVER | Optional `reason` | Added backend gap fix; Driver dashboard |
| Booking status | `/api/bookings/:bookingId/status` | PATCH | DRIVER/HOSPITAL/ADMIN | `status` using backend enum | Driver dashboard |
| Cancel booking | `/api/bookings/:bookingId/cancel` | PATCH | PATIENT/ADMIN | Optional `reason` | Booking detail page |
| Driver profile | `/api/drivers/me` | GET/PATCH | DRIVER | `displayName`, `profileImage`, `experienceYears` | Added backend gap fix; Driver dashboard |
| Admin overview | `/api/admin/overview` | GET | ADMIN | None | Added backend gap fix; Admin dashboard |
| Admin users | `/api/admin/users` | GET | ADMIN | `page`, `limit` | Added backend gap fix; Admin dashboard |
| Admin drivers | `/api/admin/drivers` | GET | ADMIN | None | Added backend gap fix; Admin dashboard |
| Driver verification | `/api/admin/drivers/:driverId/verification` | PATCH | ADMIN | `licenceVerificationStatus`, `employmentStatus` | Added backend gap fix; Admin dashboard |
| Record driver location | `/api/tracking/location` | POST | DRIVER | `ambulanceId`, optional `bookingId`, `latitude`, `longitude` | Added backend gap fix; Driver location action |
| Booking location | `/api/tracking/bookings/:bookingId/location` | GET | PATIENT/DRIVER/ADMIN | None | Added backend gap fix; Booking detail polling |

## 3. Frontend pages integrated

| Page | Existing UI | API integration | Functional status | Remaining work |
|---|---|---|---|---|
| Homepage `/` | Preserved existing design | Hospitals and ambulance search | Connected discovery | Public search does not create a booking; sign-in link now directs to booking flow |
| Login routes | Preserved existing custom UI | Auth API and role account type | Connected | Live email/provider journey not verified |
| Register/verify/reset pages | Preserved existing UI | Auth endpoints | Connected to backend | External email delivery not verified |
| User dashboard `/patient` | Replaced temporary dashboard | Booking list | Connected | Browser E2E not run |
| Booking form `/patient/book` | New page | Search, hospital list, booking creation | Connected | Requires real available inventory, approved hospital and eligible assigned Driver |
| Booking history `/patient/bookings` | New page | Booking list | Connected | Browser E2E not run |
| Booking details/tracking `/patient/bookings/:bookingId` | New page | Booking detail, cancellation, polling location | Connected with polling | Socket.IO realtime remains unavailable in backend |
| User profile `/patient/profile` | Existing page | User profile API | Connected | Emergency contact is not a backend field |
| Driver dashboard `/driver` | Replaced temporary dashboard | Driver profile, bookings, status transitions, location write | Connected | Driver accounts/data must exist and be eligible |
| Driver profile `/driver/profile` | Shared existing profile page | Shared User profile API | Partial | Driver-specific edit UI can be separated later |
| Hospital dashboard `/hospital` | Replaced temporary dashboard | Owned Hospital, fleet, bookings, update | Connected | Hospital account must own a Hospital record |
| Hospital profile `/hospital/profile` | Shared existing profile page | Shared User profile API | Partial | Hospital-specific fields are managed in dashboard |
| Admin dashboard `/admin` | Replaced temporary dashboard | Overview, users, drivers, hospitals, ambulances, bookings | Connected | Manual ambulance assignment/reassignment UI remains limited |
| Admin profile `/admin/profile` | Shared existing profile page | User profile API | Connected for common fields | No separate admin settings endpoint |
| Not found `/404` | Existing | None | Functional | None |
| Unauthorized `/unauthorized` | Existing | None | Functional | None |

## 4. New pages and components

New pages:

- `frontend/src/pages/patient/BookingPage.jsx`
- `frontend/src/pages/patient/BookingHistoryPage.jsx`
- `frontend/src/pages/patient/BookingDetailsPage.jsx`

New reusable components:

- `frontend/src/components/dashboard/DashboardShell.jsx`
- `frontend/src/components/common/StatusBadge.jsx`

Modified pages:

- User dashboard.
- Driver dashboard.
- Hospital dashboard.
- Admin dashboard.
- Public homepage copy and booking handoff.
- Router configuration.

## 5. API and authentication architecture

- The existing single Axios client remains in `frontend/src/services/api.js`.
- Base URL remains environment-driven through `VITE_API_BASE_URL`.
- Requests continue to use `withCredentials: true` for the backend HTTP-only cookie.
- No authentication token is hardcoded or stored in frontend source.
- Axios now provides consistent user-facing messages for network, 401 and API errors.
- Booking submits an `Idempotency-Key` to prevent duplicate confirmation requests.
- Existing `AuthContext` remains the source of authenticated User state.
- Existing `ProtectedRoute` role gates remain in force for `PATIENT`, `DRIVER`, `HOSPITAL` and `ADMIN`.

## 6. Backend changes made

Backend changes were necessary because the audited backend had empty Driver/Admin/Tracking routers and no Driver rejection endpoint. Changes were additive:

- Added Driver profile read/update service/controller/routes.
- Added Admin overview, user listing, Driver listing and Driver verification service/controller/routes.
- Added Driver rejection route and allowed the existing `REJECTED` booking transition for the assigned Driver.
- Added authorized Driver location ingestion and booking-scoped location read endpoints.
- Mounted Driver, Admin and Tracking routers in `backend/src/app.js`.
- Added `backend/src/tests/operationsHttp.test.js` covering role protection, admin access and tracking validation.

No model schema was changed. No records were created or modified by the implementation work.

## 7. Socket.IO integration status

The backend currently initializes Socket.IO but exposes no authenticated event handlers, event names, room structure or payload contract. The inspected `trackingSocket.js` and `notificationSocket.js` were identity stubs.

Therefore:

- No frontend socket event names were invented.
- No unauthenticated socket room was added.
- Booking detail uses the authorized HTTP location endpoint every 10 seconds while active.
- The UI explicitly says that it is using polling because backend Socket.IO events are not available.

True live tracking still requires a backend socket contract with connection authentication, booking room authorization, status events, location events and reconnect behavior.

## 8. Tests executed

- Frontend `npm run build`: **passed**; 1,735 modules transformed.
- Backend `npm test -- --runInBand`: **passed**; 13 suites, 106 tests.
- `git diff --check`: **passed**.
- Backend startup: **passed** after using the project port; connected to `myambulance` and listened on port 5000.
- `GET /health`: **HTTP 200**.
- Anonymous `GET /api/drivers/me`: **HTTP 401**.
- Anonymous `GET /api/admin/overview`: **HTTP 401**.
- No Playwright configuration was available, so browser workflows were not run.
- No live email verification/reset workflow was run.
- No two-browser Driver/User dispatch workflow was run.
- Desktop 1440px and mobile 390px visual interaction checks were not run in a browser.

## 9. Remaining incomplete functionality and known bugs

1. Socket.IO realtime tracking and notifications remain unimplemented because the backend has no event contract. Polling is the verified fallback.
2. A complete booking can only be created when the selected Ambulance is active/READY/AVAILABLE, belongs to an approved active Hospital, has an eligible verified active Driver and has a matching backend record.
3. The frontend does not yet provide full manual ambulance assignment/reassignment controls in the Admin UI, although the existing protected ambulance update API supports assignment.
4. Payment, invoice, feedback, complaints and audit-log persistence remain outside the implemented MVP.
5. Email delivery is external and was not verified.
6. No browser E2E tests or frontend unit test framework is configured.
7. Hospital and Driver accounts are provisioned outside public registration according to the backend policy.
8. The shared profile page edits common User fields; Driver-specific qualifications and Hospital-specific fields use their respective dashboards.

## 10. Final frontend completion estimate

Against the requested frontend scope:

- Authentication/profile integration: **85% implemented**.
- User booking and history workflow: **80% implemented**, not browser-verified.
- Driver dashboard/trip workflow: **70% implemented**, not browser-verified.
- Hospital dashboard: **65% implemented**.
- Admin dashboard: **65% implemented**.
- Tracking: **45% implemented** with authorized polling; Socket.IO realtime is not implemented.
- Payments/reports/feedback: **0–10%**, intentionally deferred or backend-blocked.
- Overall frontend integration: **approximately 68% implemented**.
- Verified functional completion: **approximately 42%**, because build/backend tests/HTTP smoke checks passed but real browser and multi-session workflows were not run.

These are implementation estimates, not claims that the complete ambulance journey has been demonstrated in a browser.

## 11. Recommended next verification steps

1. Seed or identify a verified PATIENT, active verified DRIVER, approved HOSPITAL and active READY AVAILABLE Ambulance without changing existing records.
2. Run the frontend and backend in separate terminals.
3. Execute the User booking flow in one browser and Driver flow in another browser.
4. Confirm the Driver location action produces a location visible on the User booking detail page.
5. Add Playwright tests for the four role workflows at 1440px and 390px.
6. Define and implement Socket.IO events only after agreeing on the backend event contract.
