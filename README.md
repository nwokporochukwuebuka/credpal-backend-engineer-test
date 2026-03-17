# FX Trading App — Backend

A production-ready backend for an FX trading platform built with NestJS, TypeORM, and PostgreSQL. Users can register, verify their email, fund a multi-currency wallet, and trade or convert between Naira (NGN) and international currencies using real-time exchange rates.

---

## Table of Contents

- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Setup Instructions](#setup-instructions)
- [Environment Variables](#environment-variables)
- [Running the App](#running-the-app)
- [API Documentation](#api-documentation)
- [Key Assumptions](#key-assumptions)
- [Architectural Decisions](#architectural-decisions)
- [Security Considerations](#security-considerations)
- [Scalability Notes](#scalability-notes)

---

## Tech Stack

| Layer          | Technology                              |
| -------------- | --------------------------------------- |
| Framework      | NestJS                                  |
| Language       | TypeScript                              |
| ORM            | TypeORM                                 |
| Database       | PostgreSQL                              |
| Authentication | JWT (Access + Refresh tokens)           |
| FX Rates       | ExchangeRate-API v6                     |
| Email          | Nodemailer (Gmail SMTP or any provider) |
| Scheduling     | @nestjs/schedule (Cron)                 |
| Validation     | class-validator + class-transformer     |
| Rate Limiting  | @nestjs/throttler                       |

---

## Project Structure

```
src/
├── app/
│   ├── features/
│   │   ├── auth/
│   │   │   ├── dto/
│   │   │   │   ├── register.dto.ts
│   │   │   │   ├── verify-otp.dto.ts
│   │   │   │   ├── login.dto.ts
│   │   │   │   └── resend-otp.dto.ts
│   │   │   ├── entities/
│   │   │   │   ├── user.entity.ts
│   │   │   │   ├── otp-verification.entity.ts
│   │   │   │   └── refresh-token.entity.ts
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   └── auth.module.ts
│   │   ├── wallet/
│   │   │   ├── dto/
│   │   │   │   ├── fund-wallet.dto.ts
│   │   │   │   ├── convert.dto.ts
│   │   │   │   └── trade.dto.ts
│   │   │   ├── entities/
│   │   │   │   ├── wallet.entity.ts
│   │   │   │   └── wallet-balance.entity.ts
│   │   │   ├── wallet.controller.ts
│   │   │   ├── wallet.service.ts
│   │   │   ├── trading.service.ts
│   │   │   └── wallet.module.ts
│   │   ├── fx/
│   │   │   ├── entities/
│   │   │   │   └── fx-rate.entity.ts
│   │   │   ├── fx.constants.ts
│   │   │   ├── fx.controller.ts
│   │   │   ├── fx.service.ts
│   │   │   └── fx.module.ts
│   │   └── transactions/
│   │       ├── dto/
│   │       │   └── transaction-query.dto.ts
│   │       ├── entities/
│   │       │   └── transaction.entity.ts
│   │       ├── transactions.controller.ts
│   │       ├── transactions.service.ts
│   │       └── transactions.module.ts
│   ├── lib/
│   │   ├── database/
│   │   │   └── database.module.ts
│   │   └── mailer/
│   │       └── mailer.module.ts
│   └── app.module.ts
├── common/
│   ├── config/
│   │   └── configuration.ts
│   ├── decorators/
│   ├── dto/
│   │   └── response.dto.ts
│   ├── entities/
│   │   └── base.entity.ts
│   ├── filters/
│   │   └── app-exception.filter.ts
│   ├── guards/
│   │   ├── jwt-auth.guard.ts
│   │   ├── jwt.strategy.ts
│   │   └── verified.guard.ts
│   ├── interceptors/
│   │   └── response.interceptor.ts
│   └── utils/
│       └── reference.util.ts
└── main.ts
```

---

## Architecture

The diagram below shows the full request lifecycle — from the client through the API layer, feature modules, TypeORM entities, PostgreSQL, and all external integrations.

```
Client
  └── ValidationPipe · JwtAuthGuard · VerifiedGuard · ResponseInterceptor · AppException
        ├── AuthController      → AuthService      → User, OTP, RefreshToken entities
        ├── WalletController    → WalletService     → Wallet, WalletBalance entities
        │                       → TradingService    → calls FxService for live rate
        ├── FxController        → FxService         → In-memory Map cache → ExchangeRate-API
        │                                           → FxRate entity (DB fallback)
        └── TransactionsController → TransactionsService → Transaction entity

All services → TypeORM Entities → PostgreSQL (Docker)
  - Pessimistic write locks on balance rows (race condition prevention)
  - CHECK (balance >= 0) constraint (double-spend last line of defence)
  - UNIQUE idempotency_key constraint (duplicate request prevention)

External integrations:
  - ExchangeRate-API v6  (/pair/BASE/QUOTE)
  - Nodemailer           (OTP emails via SMTP)
  - @nestjs/schedule     (hourly FX rate cron refresh)

Bootstrap:
  - onModuleInit seeds all FX rate pairs immediately on startup
  - synchronize: true in development (TypeORM auto-creates all tables)
  - Global prefix: /api/v1
```

---

## API Documentation

The full interactive API documentation (request bodies, responses, auth headers, and example calls for every endpoint) is available on Postman:

**[View Postman Collection →](https://documenter.getpostman.com/view/20124288/2sBXihpXgq)**

A summary of all endpoints is also included below.

---

## Setup Instructions

### Prerequisites

- Node.js >= 18
- Docker and Docker Compose
- npm >= 9

### 1. Clone the repository

```bash
git clone https://github.com/your-username/fx-trading-app.git
cd fx-trading-app
```

### 2. Install dependencies

```bash
npm install
```

### 3. Create your environment file

```bash
cp .env.example .env
```

Then fill in all the required values — see [Environment Variables](#environment-variables) below.

### 4. Start PostgreSQL with Docker Compose

The project includes a `docker-compose.yml` that spins up a PostgreSQL 16 instance. You do not need to install PostgreSQL locally.

```bash
docker compose up -d
```

This starts the `credpal-fx-db` container with PostgreSQL listening on port `5435` on your machine (mapped to `5432` inside the container). Data is persisted in the `postgres_data` Docker volume across restarts.

```yaml
services:
  postgres:
    image: postgres:16
    container_name: credpal-fx-db
    restart: always
    env_file:
      - .env
    ports:
      - '5435:5432'
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  postgres_data:
```

> Make sure your `.env` has `DB_PORT=5435` to match the mapped port.

To stop the database:

```bash
docker compose down
```

To stop and delete all data (full reset):

```bash
docker compose down -v
```

### 5. Start the app

In development, TypeORM's `synchronize: true` automatically creates all tables on first boot — no migrations needed.

```bash
npm run start:dev
```

The app will be available at `http://localhost:3000/v1`.

On first boot, the app seeds all supported FX rate pairs automatically via `onModuleInit` so rates are immediately available without waiting for the first hourly cron tick.

---

## Environment Variables

Create a `.env` file in the project root with the following:

```bash
# App
PORT=3000
NODE_ENV=development

# Database — matches docker-compose.yml port mapping (5435 on host → 5432 in container)
DB_HOST=localhost
DB_PORT=5435
DB_USER=postgres
DB_PASSWORD=yourpassword
DB_NAME=fx_trading

# Also read by the postgres Docker container via env_file
POSTGRES_USER=postgres
POSTGRES_PASSWORD=yourpassword
POSTGRES_DB=fx_trading

# JWT
JWT_ACCESS_SECRET=your_super_secret_access_key_here

# FX Rates (https://www.exchangerate-api.com)
FX_API_KEY=your_exchangerate_api_key_here

# Mail (Gmail SMTP example)
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USER=your@gmail.com
MAIL_PASSWORD=your_app_password
MAIL_FROM="FX Trading App <your@gmail.com>"

# CORS (production only — comma-separated)
ALLOWED_ORIGINS=https://yourfrontend.com
```

> **Note:** For Gmail, use an App Password (not your account password). Enable 2FA on your Google account, then generate one at myaccount.google.com/apppasswords.

---

## Running the App

```bash
# Development (with hot reload)
npm run start:dev

# Production build
npm run build
npm run start:prod

# Run tests
npm run test

# Run tests with coverage
npm run test:cov
```

---

## Endpoint Summary

**Base URL:** `http://localhost:3000/v1`

All responses follow this consistent envelope:

**Success:**

```json
{
  "status": true,
  "code": 200,
  "message": "Hello World!",
  "data": {}
}
```

**Error:**

```json
{
  "status": false,
  "code": 400,
  "message": "Bad Request",
  "errors": ["Detailed error message here"]
}
```

---

### Auth Endpoints

#### `POST /auth/register`

Register a new user. Automatically sends a 6-digit OTP to the provided email.

**Request body:**

```json
{
  "email": "user@example.com",
  "password": "securepassword123",
  "firstName": "John",
  "lastName": "Doe"
}
```

**Response `201`:**

```json
{
  "status": true,
  "code": 201,
  "message": "Registration successful. Check your email for your OTP.",
  "data": {
    "email": "user@example.com"
  }
}
```

---

#### `POST /auth/verify`

Verify OTP and activate the account. Returns tokens — the user is logged in immediately after verification.

**Request body:**

```json
{
  "email": "user@example.com",
  "code": "482910"
}
```

**Response `200`:**

```json
{
  "status": true,
  "code": 200,
  "message": "Email verified successfully",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "550e8400-e29b-41d4-a716-446655440000",
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "firstName": "John",
      "lastName": "Doe",
      "isVerified": true,
      "role": "user"
    }
  }
}
```

---

#### `POST /auth/resend-otp`

Resend OTP for unverified accounts. Invalidates all previous unused OTPs.

**Request body:**

```json
{
  "email": "user@example.com"
}
```

---

#### `POST /auth/login`

Login with email and password.

**Request body:**

```json
{
  "email": "user@example.com",
  "password": "securepassword123"
}
```

**Response `200`:**

```json
{
  "status": true,
  "code": 200,
  "message": "Login successful",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "550e8400-e29b-41d4-a716-446655440000",
    "user": {}
  }
}
```

---

#### `POST /auth/refresh`

Exchange a refresh token for a new access token. The old refresh token is revoked and a new one is issued (rotation).

**Request body:**

```json
{
  "refreshToken": "550e8400-e29b-41d4-a716-446655440000"
}
```

---

#### `POST /auth/logout`

Revoke the refresh token. Requires a valid access token in the `Authorization` header.

**Headers:** `Authorization: Bearer <accessToken>`

**Request body:**

```json
{
  "refreshToken": "550e8400-e29b-41d4-a716-446655440000"
}
```

---

### Wallet Endpoints

> All wallet endpoints require: `Authorization: Bearer <accessToken>` and a verified account.

---

#### `GET /wallet`

Get the authenticated user's wallet with all currency balances.

**Response `200`:**

```json
{
  "status": true,
  "code": 200,
  "message": "Wallet fetched successfully",
  "data": {
    "walletId": "uuid",
    "balances": {
      "NGN": 50000,
      "USD": 0.631,
      "EUR": 0
    },
    "currencies": ["NGN", "USD", "EUR"]
  }
}
```

---

#### `POST /wallet/fund`

Fund the wallet in any supported currency. Defaults to NGN if currency is not specified.

**Request body:**

```json
{
  "amount": 50000,
  "currency": "NGN",
  "idempotencyKey": "unique-client-key-001"
}
```

**Response `200`:**

```json
{
  "status": true,
  "code": 200,
  "message": "Wallet funded successfully",
  "data": {
    "newBalance": 50000,
    "currency": "NGN",
    "transaction": {
      "id": "uuid",
      "reference": "FND-1721234567890-AB3XZ",
      "type": "funding",
      "status": "completed",
      "to": { "currency": "NGN", "amount": 50000 },
      "description": "Wallet funded with 50000 NGN",
      "createdAt": "2024-07-17T10:00:00Z"
    }
  }
}
```

---

#### `POST /wallet/convert`

Convert between any two supported currencies using the live FX rate.

**Request body:**

```json
{
  "fromCurrency": "NGN",
  "toCurrency": "USD",
  "amount": 1000,
  "idempotencyKey": "unique-client-key-002"
}
```

**Response `200`:**

```json
{
  "status": true,
  "code": 200,
  "message": "Conversion successful",
  "data": {
    "summary": {
      "from": { "currency": "NGN", "spent": 1000, "newBalance": 49000 },
      "to": { "currency": "USD", "received": 0.631, "newBalance": 0.631 }
    },
    "rateUsed": 0.000631,
    "transaction": {
      "id": "uuid",
      "reference": "CVT-1721234567890-QR7YP",
      "type": "conversion",
      "status": "completed",
      "from": { "currency": "NGN", "amount": 1000 },
      "to": { "currency": "USD", "amount": 0.631 },
      "rateUsed": 0.000631,
      "createdAt": "2024-07-17T10:00:00Z"
    }
  }
}
```

---

#### `POST /wallet/trade`

Trade between NGN and another currency. One side of the trade **must always be NGN** as per the business requirement.

**Request body:**

```json
{
  "fromCurrency": "EUR",
  "toCurrency": "NGN",
  "amount": 50,
  "idempotencyKey": "unique-client-key-003"
}
```

**Response `200`:**

```json
{
  "status": true,
  "code": 200,
  "message": "Trade successful",
  "data": {
    "summary": {
      "from": { "currency": "EUR", "spent": 50, "newBalance": 0 },
      "to": { "currency": "NGN", "received": 86050.5, "newBalance": 86050.5 }
    },
    "rateUsed": 1721.01,
    "transaction": {
      "reference": "TRD-1721234567890-MN2KL",
      "type": "trade",
      "status": "completed"
    }
  }
}
```

> **Difference between `/convert` and `/trade`:** Both perform a currency exchange mechanically. `/trade` enforces the NGN constraint (one side must be NGN) and records the transaction type as `trade` for analytics purposes. `/convert` allows any currency pair and records as `conversion`.

---

### FX Rate Endpoints

> Requires: `Authorization: Bearer <accessToken>` and a verified account.

---

#### `GET /fx/rates`

Get all currently supported currency pair rates.

**Response `200`:**

```json
{
  "status": true,
  "code": 200,
  "message": "FX rates fetched successfully",
  "data": {
    "rates": [
      {
        "pair": "NGN/USD",
        "baseCurrency": "NGN",
        "quoteCurrency": "USD",
        "rate": 0.000631,
        "fetchedAt": "2024-07-17T10:00:00Z",
        "isStale": false
      },
      {
        "pair": "USD/NGN",
        "baseCurrency": "USD",
        "quoteCurrency": "NGN",
        "rate": 1585.2,
        "fetchedAt": "2024-07-17T10:00:00Z",
        "isStale": false
      }
    ],
    "lastUpdated": "2024-07-17T10:00:00Z"
  }
}
```

---

#### `GET /fx/rates/:base/:quote`

Get the rate for a specific currency pair.

**Example:** `GET /fx/rates/NGN/USD`

**Response `200`:**

```json
{
  "status": true,
  "code": 200,
  "message": "Rate for NGN/USD fetched successfully",
  "data": {
    "pair": "NGN/USD",
    "rate": 0.000631,
    "fetchedAt": "2024-07-17T10:00:00Z",
    "isStale": false
  }
}
```

---

### Transaction Endpoints

> Requires: `Authorization: Bearer <accessToken>` and a verified account.

---

#### `GET /transactions`

Get paginated transaction history with optional filters.

**Query parameters:**

| Parameter  | Type   | Description                           | Example                          |
| ---------- | ------ | ------------------------------------- | -------------------------------- |
| `type`     | string | Filter by type                        | `funding`, `conversion`, `trade` |
| `status`   | string | Filter by status                      | `completed`, `pending`, `failed` |
| `currency` | string | Filter by currency (either side)      | `NGN`, `USD`                     |
| `from`     | date   | Start date (inclusive)                | `2024-01-01`                     |
| `to`       | date   | End date (inclusive)                  | `2024-12-31`                     |
| `page`     | number | Page number (default: 1)              | `2`                              |
| `limit`    | number | Items per page, max 100 (default: 20) | `10`                             |
| `order`    | string | Sort direction (default: `desc`)      | `asc`, `desc`                    |

**Example:** `GET /transactions?type=trade&currency=NGN&page=1&limit=10`

**Response `200`:**

```json
{
  "status": true,
  "code": 200,
  "message": "Transactions fetched successfully",
  "data": {
    "transactions": [
      {
        "id": "uuid",
        "reference": "TRD-1721234567890-QR7YP",
        "type": "trade",
        "status": "completed",
        "from": { "currency": "NGN", "amount": 1000 },
        "to": { "currency": "USD", "amount": 0.631 },
        "rateUsed": 0.000631,
        "description": "Trade: 1000 NGN → 0.63100000 USD @ 0.000631",
        "completedAt": "2024-07-17T10:00:00Z",
        "createdAt": "2024-07-17T10:00:00Z"
      }
    ],
    "meta": {
      "total": 45,
      "page": 1,
      "limit": 10,
      "totalPages": 5,
      "hasNextPage": true,
      "hasPrevPage": false
    }
  }
}
```

---

#### `GET /transactions/summary`

Get an aggregated summary of the user's transaction activity.

**Response `200`:**

```json
{
  "status": true,
  "code": 200,
  "message": "Summary fetched successfully",
  "data": {
    "breakdown": [
      {
        "type": "funding",
        "status": "completed",
        "count": 3,
        "totalAmount": 150000
      },
      {
        "type": "trade",
        "status": "completed",
        "count": 12,
        "totalAmount": 85000
      },
      {
        "type": "conversion",
        "status": "completed",
        "count": 5,
        "totalAmount": 25000
      }
    ],
    "totalFundedNgn": 150000,
    "totalTradesCompleted": 12
  }
}
```

---

#### `GET /transactions/:referenceOrId`

Fetch a single transaction by its UUID or human-readable reference.

**Examples:**

- `GET /transactions/TRD-1721234567890-QR7YP`
- `GET /transactions/550e8400-e29b-41d4-a716-446655440000`

---

## Key Assumptions

**FX Rates**

- Rates are fetched from ExchangeRate-API v6 using the Pair Conversion endpoint (`/pair/BASE/QUOTE`) for precision.
- Rates are considered fresh for 1 hour. After expiry, the next request triggers a live fetch.
- If the external API is unavailable, the system falls back to the last known rate stored in the database. The response includes `isStale: true` to signal this.
- Rates are seeded on app boot and refreshed every hour via a cron job so they are always warm in both the in-memory cache and the database.
- The rate used at the time of a trade is permanently stored on the transaction record (`fxRateId`) for audit purposes.

**Wallet & Balances**

- Each user gets exactly one wallet created automatically during registration.
- Wallet balances are stored as individual rows per currency (one NGN row, one USD row, etc.) rather than a JSON blob. This makes atomic updates, locking, and querying precise and safe.
- The NGN balance row is created at registration. Rows for other currencies are created on first receipt (i.e., when a user first converts into a new currency).
- Balances are stored as `DECIMAL(20, 8)` for precision and a `CHECK (balance >= 0)` constraint at the database level is the final guard against negative balances.

**Trading**

- `POST /wallet/trade` enforces that one side of every trade must be NGN, as per the business requirement.
- `POST /wallet/convert` allows any supported currency pair and is the more general-purpose endpoint.
- The FX rate is intentionally fetched **before** the database transaction begins to keep the DB lock window as short as possible.
- Both debit and credit operations happen in a single atomic database transaction — either both succeed or neither does.

**Authentication**

- Access tokens expire in 15 minutes. Refresh tokens expire in 30 days.
- Refresh tokens are stored in the database and can be revoked on logout or compromise.
- Refresh token rotation is implemented — each use of a refresh token issues a new one and revokes the old.
- Only verified users (OTP confirmed) can access wallet, FX, and transaction endpoints.
- OTPs expire in 10 minutes and are single-use.

**Idempotency**

- Funding and trading endpoints accept an optional `idempotencyKey`. If the same key is submitted more than once, the original transaction result is returned without reprocessing. This protects against duplicate submissions from client retries.

---

## Architectural Decisions

![alt text](image.png)

### Domain-Driven Module Structure

Each feature (auth, wallet, fx, transactions) is a self-contained NestJS module with its own controller, service, entities, and DTOs. Shared concerns (guards, interceptors, filters, utilities) live in `src/common`. This makes each domain independently testable and easy to extend.

### Single Transactions Table

All money movements — funding, conversion, and trading — are recorded in one `transactions` table differentiated by a `type` enum. This simplifies querying, aggregation, and audit trails. The `from_currency`/`from_amount` columns are nullable to accommodate funding (which has no source currency).

### Wallet Balances as Rows, Not JSON

A separate `wallet_balances` row per currency per wallet was chosen over a JSON column. This enables row-level pessimistic locking during balance updates, a `CHECK (balance >= 0)` constraint at the database level, clean indexed queries, and future support for currency-specific features like limits or tiers.

### Two-Layer FX Rate Caching

FX rates use a two-layer cache: an in-memory `Map` (fastest, zero DB overhead) backed by the `fx_rates` database table (persistent across restarts, source of truth for fallback). Rates in both layers expire after 1 hour. This means trading operations never hit the external API directly in normal conditions.

### Pessimistic Write Locking

Balance rows are locked with `pessimistic_write` inside every database transaction that modifies balances. Locks are acquired in consistent alphabetical currency order to prevent deadlocks when two concurrent operations involve the same currency pair. This is the primary defence against race conditions and double-spending.

### Atomic Operations via DataSource Transactions

All multi-step database operations (register: create user + wallet + OTP; trade: debit + credit + record transaction) are wrapped in `dataSource.transaction()`. If any step fails, all changes are rolled back, leaving the database in a consistent state.

### FX Rate Fetched Outside the DB Transaction

The live exchange rate is deliberately fetched from the external API before the database transaction begins. This keeps the lock window on balance rows as short as possible — typically under 10ms — rather than holding a lock while waiting on an external HTTP call that could take seconds.

---

## Security Considerations

- Passwords are hashed with `bcrypt` at a cost factor of 12.
- JWT secrets are environment variables — never hardcoded.
- Access tokens are short-lived (15 minutes) to limit exposure if compromised.
- Refresh tokens are stored in the database and revoked on logout, enabling true session termination.
- All request bodies are validated and unknown fields are stripped via `ValidationPipe` with `whitelist: true`.
- Rate limiting is applied globally (60 requests per minute per IP) via `@nestjs/throttler`.
- The `VerifiedGuard` ensures unverified users cannot access any financial endpoints.
- Database-level `CHECK (balance >= 0)` constraint prevents negative balances even if application logic has a bug.
- `idempotencyKey` unique constraint at the database level prevents duplicate transactions even under concurrent requests.
- CORS is locked to specific origins in production.

---

## Scalability Notes

**To support millions of users:**

- **Database:** Add read replicas for query-heavy operations (transaction history, FX rate reads). The write path (balance updates) stays on the primary.
- **FX Rate Caching:** Replace the in-memory `Map` with a shared Redis cache. In a multi-instance deployment, each pod's in-memory cache is independent — Redis gives a single shared cache across all pods and survives pod restarts.
- **Wallet Locking:** The current `pessimistic_write` row-lock approach works well up to moderate scale. For very high throughput, consider a queue-based approach (e.g., BullMQ) where balance updates are serialised per wallet rather than competing for DB locks.
- **Cron Jobs:** In a multi-pod deployment, the FX rate cron job would run on every pod, causing redundant API calls. Use a distributed lock (Redis SETNX) or a dedicated worker service to ensure only one pod runs the refresh at a time.
- **Transactions Table:** Partition the `transactions` table by `created_at` (monthly partitions) as it will grow the fastest.
- **Horizontal Scaling:** The app is stateless (no in-memory session state beyond the rate cache). Swap the cache for Redis and you can run as many instances as needed behind a load balancer.
- **Adding Currencies:** Add the new currency to the `SupportedCurrency` enum and the `SUPPORTED_PAIRS` constant in `fx.constants.ts`. TypeORM will handle the schema migration automatically. No other changes required.

---

## Supported Currencies

| Code | Currency       |
| ---- | -------------- |
| NGN  | Nigerian Naira |
| USD  | US Dollar      |
| EUR  | Euro           |
| GBP  | British Pound  |

To add more currencies, extend the `SupportedCurrency` enum in `wallet-balance.entity.ts` and add the relevant pairs to `SUPPORTED_PAIRS` in `fx.constants.ts`.
