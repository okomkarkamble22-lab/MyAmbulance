# MyAmbulance

MyAmbulance contains an Express/MongoDB API and a React frontend. Authentication includes patient registration and email verification, role-specific login, cookie-based sessions, password reset, and role-protected frontend routes.

## Backend stack

- Node.js and Express
- MongoDB with Mongoose
- Socket.IO
- Jest, Nodemon, dotenv, cors, express-rate-limit, express-validator, bcryptjs, and jsonwebtoken

## Backend structure

The backend is in `backend/`. Its `src/config` directory holds application configuration; `models`, `controllers`, `services`, and `routes` reserve feature layers; `middleware`, `validators`, `sockets`, `utils`, `jobs`, and `tests` hold cross-cutting modules. `app.js` builds the Express app and `server.js` starts the HTTP server.

## Install and run

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

Use `npm start` for production-style startup and `npm test` to run the backend unit and HTTP integration suites.

## Environment

Copy `backend/.env.example` to `backend/.env`. Startup requires `MONGODB_URI` and a unique `JWT_SECRET` with at least 32 characters. Generate a secret with `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`; do not commit `.env` or credentials.

In production, configure `EMAIL_SERVICE_URL`, `EMAIL_FROM`, and `EMAIL_VERIFICATION_URL` with the HTTP email provider and the frontend verification route. `EMAIL_SERVICE_TOKEN` is available for providers that require bearer authentication. Without an email provider in development, registration still creates an unverified account, and the UI offers a resend action, but no verification or reset email can be delivered.

Public registration always creates an unverified `PATIENT` User. `DRIVER`, `HOSPITAL`, and `ADMIN` accounts must be provisioned outside public registration; the corresponding business provisioning endpoints are not implemented yet.

## Booking API

Booking creation and lifecycle writes use MongoDB transactions to reserve Ambulances and update Booking state consistently. Configure `MONGODB_URI` to connect to a replica set or sharded cluster. Standalone MongoDB deployments do not support these operations and the API responds with `503`; it does not fall back to non-transactional writes. The existing unique active-booking and idempotency indexes provide additional conflict protection. Jest tests mock transaction sessions, so they do not verify behavior against a live replica set.

The API exposes `POST /api/bookings`, scoped `GET /api/bookings` and `GET /api/bookings/:bookingId`, plus accept, status, and cancellation lifecycle routes. Booking is not connected to the public homepage flow.

## Frontend

The React frontend is located in `frontend/` and uses Vite, Tailwind CSS v4, React Router, Axios, Leaflet, Socket.IO Client, React Context, Recharts, and Lucide React.

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Set `VITE_API_BASE_URL` and `VITE_SOCKET_URL` in `frontend/.env` for the backend environment. Use `npm run build` to create a production frontend bundle.
