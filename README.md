# RezervAPI — Appointment Booking REST API

A backend-focused appointment booking API for appointment-based businesses (barbershops, clinics, studios). Customers browse available time slots and book services; business owners manage their services and appointments.

**Stack:** Node.js · TypeScript · Express · Prisma · PostgreSQL · Zod · JWT · Vitest

## 🌐 Production

**Live API:** [https://rezervapi.polatturkdev.com](https://rezervapi.polatturkdev.com/)

## Why a database-level constraint? (the interesting part)

Most booking systems check slot availability in application code:

```
if (slotIsTaken) return 409;   // ← race condition window
await createAppointment();
```

Two requests passing that check at the same time both succeed — the slot gets double-booked. Solving this with `SELECT ... FOR UPDATE` or application-level locks works, but PostgreSQL can guarantee it directly. This project puts the invariant **in the database**, where it cannot be bypassed:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment" ADD CONSTRAINT "appointment_no_overlap"
EXCLUDE USING gist (
    "businessId" WITH =,
    tstzrange("startsAt", "endsAt") WITH &&
)
WHERE ("status" = 'BOOKED');
```

An exclusion constraint with GiST indexing rejects any two `BOOKED` rows for the same business whose `[startsAt, endsAt)` ranges overlap — no matter which application, transaction isolation level, or connection tries the insert. The API layer simply attempts the insert inside a transaction and maps the constraint violation to `409 SLOT_TAKEN`. This is verified by a test that fires two concurrent booking requests at the same slot and asserts exactly one succeeds.

## Features

- **Interactive API documentation** — Swagger UI at [`/api/docs`](http://localhost:3000/api/docs), raw OpenAPI 3.0 spec at `/api/docs.json`; supports the JWT Bearer "Authorize" flow
- **JWT authentication** with role-aware middleware (`CUSTOMER` / `ADMIN`)
- **Ownership-based authorization** — only a business owner can manage its services and view its appointments
- **Availability engine** — 30-minute slot grid per business hours; slots that don't fit the service duration or conflict with existing bookings are excluded
- **DB-level double-booking prevention** (see above)
- **Input validation** with Zod on every body/query; uniform error envelope `{ "error": { "code", "message", "details?" } }`
- **Rate limiting** (global + stricter on auth endpoints)
- **Cancel semantics** — cancelled slots immediately become re-bookable (partial index ignores non-`BOOKED` rows)
- **Integration test suite** (Vitest + Supertest) against an isolated test database

## ER Diagram

```mermaid
erDiagram
    User ||--o{ Business : "owns"
    User ||--o{ Appointment : "books"
    Business ||--o{ Service : "offers"
    Business ||--o{ Appointment : "hosts"
    Service ||--o{ Appointment : "for"

    User {
        int id PK
        string email UK
        string passwordHash
        string name
        enum role
    }
    Business {
        int id PK
        string name
        int ownerId FK
        int openHour
        int closeHour
    }
    Service {
        int id PK
        int businessId FK
        string name
        int durationMinutes
        int priceCents
    }
    Appointment {
        int id PK
        int businessId FK
        int serviceId FK
        int customerId FK
        timestamptz startsAt
        timestamptz endsAt
        enum status
    }
```

## API Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Register (`{email, password, name}`) → `{token, user}` |
| POST | `/api/auth/login` | — | Login → `{token, user}` |
| GET | `/api/auth/me` | Bearer | Current user |
| POST | `/api/businesses` | Bearer | Create a business (caller becomes owner) |
| GET | `/api/businesses` | — | List businesses |
| GET | `/api/businesses/:id` | — | Business detail with services |
| POST | `/api/businesses/:id/services` | Bearer (owner) | Add a service |
| GET | `/api/businesses/:id/services` | — | List services |
| GET | `/api/businesses/:id/availability?date=YYYY-MM-DD&serviceId=N` | — | Free slots for that day |
| POST | `/api/appointments` | Bearer | Book (`{businessId, serviceId, startsAt}`); conflict → `409 SLOT_TAKEN` |
| GET | `/api/appointments/me` | Bearer | My appointments |
| GET | `/api/businesses/:id/appointments?date=` | Bearer (owner) | Business appointments |
| PATCH | `/api/appointments/:id/cancel` | Bearer (customer or owner) | Cancel a booked appointment |

### Example

```bash
# Register
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"me@demo.dev","password":"password123","name":"Me"}'

# Book a slot (token from register/login)
curl -X POST http://localhost:3000/api/appointments \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"businessId":1,"serviceId":1,"startsAt":"2026-12-01T10:00:00"}'
```

## Setup

Prerequisites: Node.js 22+, Docker.

```bash
docker compose up -d db          # PostgreSQL 16 (+ test database, see docker/init.sql)
cp .env.example .env             # then set a real JWT_SECRET
npm install
npm run migrate                  # prisma migrate dev
npm run seed                     # demo data: owner@demo.dev / customer@demo.dev (password123)
npm run dev                      # http://localhost:3000
```

## Tests

```bash
npm test
```

Vitest runs against a separate test database (`rezerv_test`, created by `docker/init.sql`; connection via `TEST_DATABASE_URL`). The global setup applies migrations to it automatically, so the application database is never touched. The suite covers auth, ownership rules, slot validation (past / off-grid / outside business hours / duration doesn't fit), availability generation, cancellation semantics, and the concurrent double-booking scenario.

## Architecture Notes

- **Modular structure** — `src/modules/<domain>/` each owns its routes, validation, and service layer; shared cross-cutting concerns (auth middleware, error handler, validation) live in `src/middleware/`
- **Single error funnel** — every failure passes through one middleware that maps `HttpError`, `ZodError`, Prisma error codes (`P2002`, `P2025`), and the PostgreSQL exclusion violation (`23P01`) to the uniform error envelope
- **Time model** — times are treated as server-local "naive" times; this is a deliberate simplification for single-timezone deployments and is the main known limitation
- **Atomic booking** — the booking endpoint performs a single `INSERT`; atomicity and conflict detection are delegated to PostgreSQL

## Known Limitations

- Single timezone (server-local); no per-business timezone or DST handling
- No refresh tokens (1-day access token only)
- No pagination on list endpoints
