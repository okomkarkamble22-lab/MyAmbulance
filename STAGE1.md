# Stage 1 verification

Date: 2026-12-31

Scope: registration, approval, Hospital-to-Driver ambulance assignment, bookable search, dispatch, refresh recovery, acceptance concurrency, and the User/Driver browser path.

All database-backed checks in this stage used only `mongodb://127.0.0.1:27017/myambulance_test`. No real database was used. The integration test refuses to start unless the parsed database name ends in `_test`.

## Changes made

- Added `backend/src/scripts/seedTestAccounts.js` and the `seed:test-accounts` backend script. It requires `TEST_ADMIN_PASSWORD`, `TEST_DRIVER_PASSWORD`, `TEST_USER_PASSWORD`, and `TEST_HOSPITAL_PASSWORD`; values are never printed.
- Added `POST /api/auth/register/driver` and `POST /api/auth/register/hospital` in `backend/src/routes/authRoutes.js`, with controllers/services/validators in `backend/src/controllers/authController.js`, `backend/src/services/authService.js`, and `backend/src/validators/authValidator.js`.
- New Driver and Hospital accounts start inactive/pending. Admin Driver verification and Hospital approval activate the corresponding account.
- Public registration cannot select a role: the normal registration body is exact-validated, so an attempted `role: ADMIN` registration is rejected.
- Hospital ambulance assignment is transactional and restricted to the owning active, approved Hospital (or Admin). Driver assignment requires an active account, active employment, and a verified licence. The inverse Driver reference is maintained.
- A newly registered ambulance becomes active when an authorized approved Hospital moves it to `READY`; it can then be made `AVAILABLE`.
- Nearby search now excludes ambulances without an assigned eligible Driver, without a recent Location, or operated by a non-approved/inactive Hospital. Search results now expose the `id` and latest `location` fields expected by the frontend.
- Fixed `frontend/src/pages/patient/BookingPage.jsx`: the GPS handler shadowed React Router's `useLocation`, which caused a runtime TDZ error and a blank booking page.

## Tests passed

Command, run with explicit test-only environment:

```text
cd backend
MONGODB_URI=mongodb://127.0.0.1:27017/myambulance_test
NODE_ENV=test
JWT_SECRET=<test-only value>
npm test -- --runTestsByPath src/tests/stage1.integration.test.js
```

Result: `1` suite passed, `4` tests passed.

The focused tests cover:

1. Newly registered Driver and Hospital are pending; public Admin registration is rejected.
2. Admin approval activates both accounts; the approved Hospital assigns the newly registered Driver; wrong-Hospital assignment is forbidden; search returns the bookable ambulance.
3. A booking emits to the Driver room, remains visible after a Driver booking-list refresh, the Driver accepts, and the User receives `booking:accepted`.
4. Concurrent acceptance attempts by two Drivers produce exactly one successful acceptance.

The frontend production build also passed:

```text
cd frontend
npm run build
```

## Two-browser verification

Backend and frontend were started with the test database and separate Playwright browser contexts were used for `test.user` and `test.driver`.

Passed:

- User login and `/patient` dashboard.
- Driver login and `/driver` dashboard.
- User opened booking, selected an approved destination, searched, selected the available ambulance, and submitted.
- Driver received the pending offer in `driver:<driverId>`.
- The offer survived a Driver page refresh.
- Driver accepted the offer.
- User's `/patient/bookings` screen displayed `Accepted`.
- Both browser contexts reported zero page errors in the successful run.

The Driver dashboard has no explicit “Go online” toggle. The tested online precondition is the assigned ambulance being `READY` and `AVAILABLE`; the dashboard does expose GPS sharing while a trip is active. This is a remaining UI feature gap, not an unverified dispatch result.

## Newly registered end-to-end path

The focused integration test uses freshly registered Driver and Hospital accounts, then performs Admin approval, assignment, location insertion, availability, search, and booking dispatch. It is not limited to the seeded Driver/Hospital fixture.

The browser journey intentionally uses the requested seeded `test.user` and `test.driver` sessions. A newly registered Driver/Hospital browser journey is not run because the new accounts remain unable to log in until the separate Admin approval step; that approval and the resulting full backend path are covered by the integration test.

## Repository-wide test status

The full backend command was attempted against `myambulance_test` only:

```text
cd backend
npm test
```

Result: `13` suites passed and `6` suites failed (`143` passed tests, `43` failed tests). The failures are concentrated in older ambulance model/service/HTTP tests that still use the prior `vehicleNumber`/`status` contract, mock the old service signature, or do not provide the now-required Hospital/Driver account fields. They are separate from the new focused Stage 1 suite, which passed. No tests were run against a non-test database.

## Known remaining gaps / unverified items

- No explicit Driver online/offline control is present in `frontend/src/pages/driver/DriverDashboardPage.jsx`; online state is currently managed through ambulance availability APIs.
- Hospital dashboard UI does not yet expose a Driver-assignment form; the permission-checked API path is implemented and tested.
- The new registration forms and approval flow were API/integration-tested; a browser form journey for newly registered accounts after Admin approval remains unverified.
- Real GPS hardware, browser geolocation permission behavior, map tile availability, external geocoding/routing, ETA, email delivery, production proxy behavior, and multi-instance socket behavior remain unverified.
- The repository-wide legacy tests need migration to the current ambulance schema and service contract.

## Start and login steps

1. Start MongoDB and seed only the test database. From `backend`, set the four password environment variables and run:

   ```text
   npm run seed:test-accounts
   ```

   The command refuses to run unless `MONGODB_URI` names a database ending in `_test`.

2. Start the backend with the same test URI, a test-only `JWT_SECRET`, `PORT=5100`, and `CLIENT_URL=http://127.0.0.1:5174`:

   ```text
   npm start
   ```

3. Start the frontend with:

   ```text
   VITE_API_BASE_URL=http://127.0.0.1:5100/api
   VITE_SOCKET_URL=http://127.0.0.1:5100
   npm run dev -- --host 127.0.0.1 --port 5174
   ```

4. Open `http://127.0.0.1:5174/login/user` for the seeded User, `http://127.0.0.1:5174/login/driver` for the seeded Driver, and `http://127.0.0.1:5174/login/admin` for the seeded Admin. Use the passwords supplied through the corresponding `TEST_*_PASSWORD` environment variables; do not put them in source control.

5. Register a Driver or Hospital at `/register`, then sign in as Admin and approve/verify the account before attempting its role-specific login. Admin accounts are provisioned/seeded only; there is no public Admin registration.
