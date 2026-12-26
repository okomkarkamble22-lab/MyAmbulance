# MyAmbulance E2E Test Report

Date: 2026-12-26  
Scope: source audit, backend regression tests, frontend production build, browser smoke tests, HTTP authorization checks, and targeted tracking hardening.

## 1. Executive result

The existing integration is materially functional, but the complete multi-role ambulance journey is not yet verified in a browser. The core backend and frontend build are green. Browser smoke coverage now exists for desktop and mobile, with isolated browser contexts ready for User, Driver, Admin, and Hospital workflows.

Estimated completion:

- Implemented scope: approximately **70%** of the requested academic MVP.
- Verified functional scope: approximately **45%**. This includes backend tests, build verification, HTTP smoke checks, public browser behavior and protected-route behavior; it does not include a seeded multi-session dispatch journey.

## 2. Features tested

- Authentication route protection and role route mapping.
- User booking, history, details, cancellation and idempotency code paths through backend tests.
- Driver accept/reject and trip status transition code paths.
- Admin and Driver API role protection.
- Hospital and ambulance API validation and approval foundations.
- Authorized tracking reads and Driver location writes.
- Tracking polling cleanup, network error presentation and stale-location labeling by source inspection.
- Responsive public and protected-route smoke behavior at 1440px and 390px.

## 3. Actual test results

| Check | Result |
|---|---|
| Frontend production build | Passed; Vite transformed 1,735 modules |
| Backend automated tests | Passed; 13 suites, 107 tests |
| `git diff --check` | Passed |
| Backend `/health` | Passed; HTTP 200, `{"status":"ok"}` |
| Anonymous Driver endpoint | Passed authorization check; HTTP 401 |
| Anonymous Admin endpoint | Passed authorization check; HTTP 401 |
| Browser smoke, desktop 1440px | Passed: public discovery and protected URL redirects |
| Browser smoke, mobile 390px | Passed: public discovery and protected URL redirects |
| Browser role login workflows | Skipped: no E2E credentials supplied |
| MongoDB connection | Existing backend reported a successful connection to `myambulance`; no records were changed |

The backend port was already occupied by a running server during the final startup attempt. The attempted process connected to MongoDB and then exited with `EADDRINUSE`; the already-running server answered the health and authorization checks.

## 4. Browser test harness

Added:

- `frontend/playwright.config.js`
- `frontend/e2e/role-workflows.spec.js`
- `npm run e2e` script

The harness creates a separate browser context for each role workflow and runs desktop/mobile projects. Set `E2E_USER_EMAIL`, `E2E_USER_PASSWORD`, `E2E_DRIVER_EMAIL`, `E2E_DRIVER_PASSWORD`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`, `E2E_HOSPITAL_EMAIL`, and `E2E_HOSPITAL_PASSWORD` to execute credential-dependent workflows. Credentials are never written to this report.

## 5. Workflow results

### User

The booking UI is connected to hospital lookup, ambulance search, booking creation with an idempotency key, history, details, cancellation and authorized location polling. The full registration/email-verification/search/book workflow was not run because no test credentials or email-verification mechanism was provided for this execution.

### Driver

The dashboard is connected to assigned bookings, accept/reject, arrived, onboard/in-progress, completed and manual location reporting. A complete Driver session and database-backed trip transition were not run because no Driver credentials were provided.

### Admin

Admin overview, users, Driver verification, Hospital approvals, ambulance list and booking list endpoints/UI are present. An Admin session and mutating approval/reassignment workflow were not run because no Admin credentials were provided.

### Hospital

Hospital profile, owned fleet and relevant booking views are connected. A Hospital session was not run because no Hospital credentials were provided.

## 6. MongoDB verification

No existing records were reset, deleted or enumerated for this task. Backend tests cover persistence rules with mocked model boundaries, including:

- User eligibility for booking.
- Ambulance reservation and duplicate/concurrent reservation rejection.
- Idempotent duplicate booking submission.
- Driver assignment and lifecycle transitions.
- Cancellation and ambulance release.
- Hospital approval and role-scoped booking queries.

A real seeded User/Driver/Hospital/Ambulance booking transaction remains unverified in this run.

## 7. Tracking verification

Tracking is **authorized HTTP polling**, not Socket.IO real-time tracking. The backend still has no authenticated Socket.IO event/room contract, so the frontend does not invent socket events.

Verified or inspected:

- User access is restricted to their own booking.
- Driver access is restricted to assigned bookings.
- Admin access follows the tracking route role policy.
- Driver location writes require the assigned ambulance.
- Driver location writes now also require the booking to use that ambulance.
- Location responses now include `isStale` when the latest coordinate is older than 60 seconds.
- Booking detail polling uses a 10-second interval and clears the interval on unmount/status change.
- Polling failures are shown as a user-facing tracking error.
- Missing browser geolocation is handled in the booking and Driver screens.

## 8. Security findings

No new critical authorization defect was found. Backend authorization remains the enforcement boundary; frontend route protection is only a convenience layer.

Fixed during this task:

1. Driver location submission could associate a location with a booking belonging to the Driver but using a different ambulance. The service now rejects that mismatch with HTTP 403.
2. Tracking responses did not distinguish fresh from stale coordinates. They now expose a stale flag and the UI labels stale data honestly.

Existing safeguards include role middleware, scoped booking queries, ownership checks, input validation, idempotency handling and one-active-booking ambulance reservation constraints.

## 9. Responsive testing

Playwright smoke checks passed at:

- Desktop: 1440 × 900.
- Mobile: 390 × 844.

The checks covered public discovery rendering and direct protected-route redirects. Full dashboard interaction at both sizes remains dependent on role credentials and seeded data.

## 10. Bugs discovered and fixed

- Cross-ambulance Driver location association: fixed and covered by a regression test.
- Missing stale-location signal: fixed in service response and Booking Details UI.
- Tracking request errors were silently swallowed: fixed with a visible tracking error state.
- Booking Details polling now guards asynchronous state updates after unmount and cleans up its interval.

## 11. Remaining limitations

- No live Socket.IO tracking or notification events.
- No supplied test accounts for four-role browser journeys.
- Email delivery and email verification were not exercised.
- No real seeded multi-session User/Driver booking flow was executed.
- Payment, feedback, complaint and persisted audit-log workflows remain outside the MVP.
- Admin manual ambulance assignment/reassignment UI remains limited.
- Browser E2E tests are smoke/credential-driven; they do not create or delete database fixtures automatically.

## 12. Recommended next sprint

1. Provide a disposable seeded E2E dataset and run the four credential-driven workflows in separate contexts.
2. Verify a real User booking through Driver acceptance, location update, status progression and cancellation/completion in MongoDB.
3. Add fixture cleanup or isolated test data without touching existing academic records.
4. Define authenticated Socket.IO rooms/events and replace polling only after the contract is implemented.
5. Complete Admin assignment/reassignment controls and Hospital booking actions.
6. Add CI execution for `npm run build`, backend tests and Playwright desktop/mobile smoke tests.
