# MyAmbulance – Smart Ambulance Booking & Emergency Response System

MyAmbulance is an academic ambulance discovery, booking, dispatch, and tracking platform. It connects Users with available ambulances and approved Hospitals while providing operational workflows for Drivers, Hospitals, and Administrators.

The project is organized as a React/Vite frontend and an Express/MongoDB backend. It demonstrates secure API design, validation, role-based access control, Socket.IO integration, Leaflet maps, and automated testing.

## Project objectives

- Simplify ambulance discovery during medical emergencies.
- Help Users find nearby ambulances and approved Hospitals.
- Support authenticated booking and booking lifecycle management.
- Give Drivers access to dispatch offers, trip status updates, and location reporting.
- Give Hospitals tools for hospital and ambulance operations.
- Give Administrators oversight of Users, Drivers, Hospitals, ambulances, and bookings.

## Main features

- User registration, email verification, login, logout, password reset, and cookie-based sessions.
- Role-protected User, Driver, Hospital, and Admin routes.
- Approved Hospital directory and nearby ambulance search.
- Ambulance categories, facilities, availability, and operational status management.
- Booking creation, idempotency protection, lifecycle status changes, cancellation, and transaction-aware reservation logic.
- Driver dispatch offers with accept/reject and redispatch handling.
- Leaflet maps, pickup and destination visualization, location reporting, stale-location handling, HTTP tracking fallback, and Socket.IO events.
- Booking history/details, role dashboards, backend Jest tests, frontend production builds, and Playwright browser workflows.

## Role modules

| Role | Responsibilities |
| --- | --- |
| User | Register, verify email, sign in, search ambulances, choose a Hospital, create and manage bookings, view booking history/details, and follow tracking information. |
| Driver | Register or sign in, manage profile and availability, view assigned work and dispatch offers, accept or reject offers, update trip status, and report location. |
| Hospital | Manage Hospital information, ambulances, availability, assigned Drivers, and relevant bookings. |
| Admin | Review platform overview data, manage Users, verify Drivers, approve Hospitals, and oversee ambulances and bookings. |

## Live ambulance tracking

The application uses Leaflet for interactive maps and Socket.IO for real-time communication. Authorized tracking endpoints and the frontend polling fallback support location reads and Driver location writes when a live socket update is unavailable. Booking and trip status updates are protected by authentication and role authorization.

## Technology stack

### Frontend

- React 18 and React Router
- Vite
- Axios and React Context
- Leaflet and React Leaflet
- Socket.IO Client
- Recharts and Lucide React
- Tailwind CSS v4 dependencies

### Backend

- Node.js with Express
- MongoDB with Mongoose
- Socket.IO
- JWT, HttpOnly cookies, and bcryptjs
- express-validator, CORS, and express-rate-limit
- Jest and Nodemon

## Screenshots

Screenshots are stored in [`screenshots/`](./screenshots/):

- [Home desktop](./screenshots/home-1440.png) · [Home mobile](./screenshots/home-390.png)
- [Find Ambulance desktop](./screenshots/find-1440.png) · [Find Ambulance mobile](./screenshots/find-390.png)
- [Filter desktop](./screenshots/filter-1440.png) · [Filter mobile](./screenshots/filter-390.png)
- [Available ambulance desktop](./screenshots/available-demo-1440.png) · [Available ambulance mobile](./screenshots/available-demo-390.png)

## Repository structure

```text
MyAmbulance/
├── .github/workflows/        # CI workflows
├── backend/                  # Express API, MongoDB models, services, sockets, and tests
├── frontend/                 # React/Vite application and browser tests
├── screenshots/              # Project screenshots
├── docs/
│   ├── architecture/         # Architecture and implementation notes
│   └── project-documentation/ # Test reports and verification notes
├── .gitignore
├── README.md
├── package.json
└── package-lock.json
```

The backend follows a routes → controllers → services → models structure. Validators and middleware protect request boundaries; sockets, jobs, and utilities provide cross-cutting behavior. The frontend is organized around pages, layouts, components, contexts, hooks, services, and route configuration.

## Installation

Requirements: Node.js 20 or newer, npm, and a MongoDB deployment that supports the transaction behavior used by booking writes. A replica set or sharded deployment is required for transaction-backed booking operations.

```bash
cd backend
npm install

cd ../frontend
npm install
```

Runtime dependencies are defined independently in `backend/package.json` and `frontend/package.json`; use their lockfiles for reproducible installs.

## Environment setup

Do not commit `.env` files or secrets. Copy the checked-in examples:

```bash
cd backend
cp .env.example .env

cd ../frontend
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`.

Backend values are documented in [`backend/.env.example`](./backend/.env.example). At minimum, configure:

- `MONGODB_URI`
- `JWT_SECRET` with at least 32 characters
- `PORT` and `CLIENT_URL` as needed for the local environment

Email delivery, dispatch timing, and tracking freshness settings are also available in the backend example file.

Frontend values are documented in [`frontend/.env.example`](./frontend/.env.example). Configure:

- `VITE_API_BASE_URL`, normally `http://localhost:5000/api`
- `VITE_SOCKET_URL`, normally `http://localhost:5000`
- Optional tile, routing, geocoding, and tracking settings when required

## Run the application

Start the backend in one terminal:

```bash
cd backend
npm run dev
```

Use `npm start` for a production-style backend start. The API health endpoint is available at `GET /health`.

Start the frontend in another terminal:

```bash
cd frontend
npm run dev
```

Keep the frontend hostname consistent with `CLIENT_URL` when testing cookie-authenticated requests.

## Verification commands

```bash
cd backend
npm test

cd ../frontend
npm run build
npm run e2e
```

Playwright workflows may require a running backend and suitable test data. Do not use production credentials or a production database for automated tests.

## Backend and API overview

The Express application is mounted under `/api` and includes:

- `/api/auth` — registration, role registration, login, logout, current-user, verification, and password reset.
- `/api/users` — authenticated User profile operations.
- `/api/hospitals` — public directory, Hospital management, and Admin approval.
- `/api/ambulances` — listing, nearby search, details, status, availability, and management.
- `/api/bookings` — create, list, detail, accept/reject, status updates, cancellation, and simulation support.
- `/api/drivers` — Driver profile and assignable Driver operations.
- `/api/admin` — Admin overview, User/Driver management, and verification actions.
- `/api/tracking` — authorized booking location reads and Driver location writes.
- `/api/notifications` and `/api/feedback` — notification and feedback endpoints.

The API uses response envelopes containing `success`, `message`, and `data`. Authentication uses role-aware middleware, request validation, origin protection for state-changing browser requests, and HttpOnly cookie sessions.

## Main application workflow

1. A User registers and verifies their email, then signs in.
2. The User enters a pickup location, destination Hospital, ambulance category, and optional facilities.
3. The frontend queries the Hospital directory and nearby ambulance search API.
4. An authenticated User can create a booking. Booking services validate eligibility and reserve resources using transaction-aware logic and idempotency protection.
5. Dispatch selects an eligible Driver and sends an offer through the supported dispatch flow.
6. The Driver accepts or rejects the offer, updates trip status, and reports location while the trip is active.
7. The User, Hospital, and Admin views receive booking/tracking updates through authorized REST and Socket.IO flows, with HTTP polling available where applicable.

## Project documentation

Historical implementation notes and verification reports are organized under [`docs/`](./docs). They document decisions and test evidence without being required at runtime.

## Academic submission note

This repository keeps the backend and frontend as separate packages so each layer can be installed, tested, and demonstrated independently. CI in [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) runs backend tests and the frontend production build on pushes and pull requests to `main`.
