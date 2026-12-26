# MyAmbulance Hospital Data & Booking Workflow Fix Report

Date: 2026-12-26  
Scope: Investigation and fix of missing hospital data in the booking UI and booking request failures.

---

## 1. Root Causes Identified

### Problem 1 — Missing Hospitals ("Any hospital" dropdown)
1. **Empty `hospitals` collection in MongoDB**:
   - Direct read-only inspection of the `myambulance` replica set (`rs0`) revealed:
     `users: 3, hospitals: 0, ambulances: 0, drivers: 0, bookings: 0, locations: 0`.
   - The backend API (`GET /api/hospitals`) was working properly and already enforces `approvalStatus: 'APPROVED'` and `isActive: true` for anonymous and `PATIENT` requests.
2. **Homepage dropdown coupled to directory search (`frontend/src/pages/public/Homepage.jsx`)**:
   - The `"Destination Hospital"` `<select>` inside the booking form reused the `hospitals` state filtered by `hospitalSearch` (the Hospital Directory search box). Searching in the directory would remove all non-matching hospitals from the dropdown.
   - When no hospitals were returned, the dropdown showed only `"Any hospital"` with no loading/empty/error message.

### Problem 2 — Booking Requests Not Being Sent
1. **Axios array query serialization rejected by `checkExact` (HTTP 400 bug)**:
   - Axios defaults to serializing `{ facility: ['OXYGEN'] }` as `?facility[]=OXYGEN`.
   - Express Validator's `ambulanceSearchExact` (`checkExact`) strictly rejects unknown query keys like `facility[]`, causing `GET /api/ambulances/search` to return **HTTP 400 `Validation failed`** whenever **any** medical facility checkbox was selected on either `Homepage.jsx` or `BookingPage.jsx`.
2. **Homepage search form UX gap (`frontend/src/pages/public/Homepage.jsx`)**:
   - The `"Any hospital"` dropdown resides on `Homepage.jsx` inside a card titled **"Book Your Ambulance"**, but its submit button (`Search Ambulances`) strictly searches nearby inventory (`GET /api/ambulances/search`) and never creates a booking. Search results also had no direct action link to continue to `/patient/book` (or `/login/user`).
3. **Frontend booking validation & error visibility (`frontend/src/pages/patient/BookingPage.jsx`)**:
   - Backend `bookingCreateValidator` requires `pickup.description` length `>= 3`, whereas the frontend input lacked `minLength={3}`.
   - Errors returned during booking confirmation (such as `403` unverified email, `409` ambulance unavailable, or field-level validation errors) only appeared at the top banner, where they could be scrolled out of view.
   - The post-confirmation CTA used `<a href>` (full page reload) instead of React Router `<Link>`, dropping live Socket.IO state.
4. **Live MongoDB prerequisites for creating a real booking**:
   - Inspection confirmed `ambulances: 0`, `drivers: 0`, `locations: 0` (so no bookable ambulance inventory with a recent location exists yet).
   - All 3 existing `PATIENT` accounts have `isVerified: false`; `bookingService.createBooking` rightly enforces `isActive && isVerified && role === 'PATIENT'` (HTTP 403 otherwise). No existing user records were modified and email verification was not bypassed.
   - Note: `backend/.env` sets `CLIENT_URL=http://localhost:5173`. Accessing the frontend via `http://127.0.0.1:5173` instead of `http://localhost:5173` will cause `originProtection` to reject cookie-authenticated `POST`/`PATCH` requests with HTTP 403.

---

## 2. Files Modified / Added

### Added
- `backend/src/scripts/seedPuneHospitals.js` — safe, idempotent development seed script for 16 realistic Pune hospitals (14 `APPROVED` + 2 `PENDING`).

### Modified
- `backend/package.json` — added `"seed:hospitals": "node src/scripts/seedPuneHospitals.js"`.
- `frontend/src/services/api.js` — added `paramsSerializer: { indexes: null }` so multi-select array query params serialize as `facility=A&facility=B` instead of `facility[]=A&facility[]=B`.
- `frontend/src/pages/public/Homepage.jsx`:
  - Decoupled `dropdownHospitals` (unfiltered approved list) from the directory `hospitalSearch` list.
  - Added clear loading/error/empty dropdown placeholder copy.
  - Kept `Search Ambulances` strictly as a search (does NOT create a booking) and added `"Continue to booking"` / `"Sign in to book"` links on each search result.
- `frontend/src/pages/patient/BookingPage.jsx`:
  - Added hospital loading/empty/error states in the Destination Hospital dropdown.
  - Added `minLength={3}` client check on `pickupDescription` matching backend validation.
  - Surfaced backend field-level validation messages when present.
  - Added contextual `bookingError` alert inside the booking confirmation sidebar.
  - Switched the booking confirmation link from `<a href>` to React Router `<Link>`.

No unrelated modules were changed, and existing Socket.IO and Leaflet implementations remain preserved.

---

## 3. Hospital Data Solution

- Created [seedPuneHospitals.js](file:///c:/Users/LENOVO/Downloads/MyAmbulance-project/backend/src/scripts/seedPuneHospitals.js):
  - Refuses to execute when `NODE_ENV === 'production'`.
  - Never deletes, drops, resets, or overwrites existing records.
  - Deduplicates case-insensitively on `{ name, address, city, state, postalCode }` collation `{ locale: 'en', strength: 2 }`.
  - Creates one dedicated `HOSPITAL`-role owner user per seeded hospital (with a random `crypto.randomBytes(24)` bcrypt-hashed password) to satisfy the unique `ownerUser` schema constraint.
  - Seeds **14 `APPROVED` & active hospitals** across Pune (e.g., Ruby Hall Clinic, Jehangir Hospital, Sahyadri Deccan, Deenanath Mangeshkar, KEM, Manipal Kharadi & Baner, Jupiter Baner, Noble Hadapsar, Poona Hospital, Sancheti, Sahyadri Nagar Road, Aditya Birla Memorial, Surya Wakad).
  - Seeds **2 `PENDING` hospitals** (Bharati Hospital, Lifepoint Multispeciality) visible **only** to `ADMIN` to preserve and demonstrate the existing approval workflow.
- Verified idempotency by running `npm run seed:hospitals` twice:
  - Run 1: `{"created":16,"skipped":0,"ownersCreated":16,"totalDefined":16}`
  - Run 2: `{"created":0,"skipped":16,"ownersCreated":0,"totalDefined":16}`
- Verified public API visibility via `hospitalService.listHospitals(null, { limit: 100 })`:
  - `totalHospitals: 16`, `pendingHospitals: 2`, `publicReturned: 14`, `allPublicApproved: true`, `patientUsersUnchanged: 3`.

---

## 4. Booking Workflow Status & Changes

Traced end-to-end:
1. **Search ambulances**: Fixed Axios `facility[]` serialization bug so `GET /api/ambulances/search` passes `ambulanceSearchExact` (`checkExact`) with 0, 1, or multiple selected facilities.
2. **Display available ambulances**: Cards + Leaflet map markers work with `distanceKm` and hospital details.
3. **Select an ambulance**: Selecting from either the list or the map marker highlights the unit cleanly.
4. **Submit booking confirmation**: `POST /api/bookings` sends `{ ambulanceId, destinationHospitalId, pickup: { description, latitude, longitude }, requestedCategory, requiredFacilities }` with `Idempotency-Key` header. Exact match to `bookingCreateValidator` / `bookingCreateExact`.
5. **Create booking in MongoDB**: Confirmed MongoDB topology is replica set `rs0` (`isWritablePrimary: true`), so transactions are supported.
6. **Notify Driver/Hospital/User/Admin**: `bookingController.createBooking` triggers `emitBookingEvent(booking, 'created')` after transaction commit.
7. **Update User booking history**: Confirmation CTA now uses React Router `<Link>` to `/patient/bookings/:id`, and `BookingHistoryPage` retrieves persisted bookings via `GET /api/bookings`.

---

## 5. Tests Executed & Results

| Check | Result |
|---|---|
| `npm run seed:hospitals` (Run 1) | **Passed** — `created: 16, skipped: 0, ownersCreated: 16` |
| `npm run seed:hospitals` (Run 2 — idempotency) | **Passed** — `created: 0, skipped: 16, ownersCreated: 0` |
| Public hospital API filter verification | **Passed** — 14 approved returned, 2 pending hidden, 3 existing patients untouched |
| Axios query serialization check | **Passed** — `facility=OXYGEN&facility=VENTILATOR` (no `[]`) |
| Backend Jest suite (`npm test`) | **Passed** — 15 suites, 121 tests passed, 0 failed |
| Frontend production build (`npm run build`) | **Passed** — 1,794 modules transformed |
| `git diff --check` | **Passed** |

---

## 6. Remaining Limitations

- **No seeded ambulances/drivers/locations**: Because the prompt requested hospital seeding only (and not overwriting/fabricating driver or live GPS records), `ambulances: 0`, `drivers: 0`, and `locations: 0` remain empty until created through Hospital/Driver/Admin workflows. Without an active, verified Driver and a fresh ambulance location (recorded within 5 minutes), ambulance search will legitimately return empty results and no booking can be created.
- **Unverified existing PATIENT accounts**: The 3 pre-existing `PATIENT` records in MongoDB have `isVerified: false`. Email verification is intentionally enforced by `bookingService.createBooking` and must be completed before creating bookings.
- **Localhost vs `127.0.0.1` origin**: Open the frontend at `http://localhost:5173` (matching `CLIENT_URL` in `backend/.env`) so `originProtection` allows cookie-authenticated booking mutations.
