# Banking Ledger API

A Node.js, Express and MongoDB backend that moves money between accounts using **double-entry ledger accounting**, **idempotent requests** and **atomic, concurrency-safe transfers**.

Live API: https://banking-ledger-system-pe4t.onrender.com/ (free Render instance: the first request after a period of inactivity can take about a minute)

> This project started from a tutorial. After that I found and fixed an access-control bug, a race condition that allowed overdrafts, weak amount validation and several security gaps, and added an automated test suite that proves each fix. See "What I changed" below.

## Features

- **Immutable double-entry ledger.** Every transfer writes one DEBIT and one CREDIT row. Rows can never be updated or deleted. Balances are *derived* by summing the ledger, never stored.
- **Atomic transfers.** Both ledger rows and the status change commit together or not at all (MongoDB transactions).
- **Idempotency keys.** Retrying the same request never moves money twice. Keys are scoped per user, and reusing a key for a different request returns 422.
- **Concurrency safety.** Simultaneous transfers from one account cannot overdraw it.
- **Authorization.** You can only send money from accounts you own. A separate system-user role seeds initial funds.
- **Auth.** JWT in an HttpOnly cookie or Bearer header, bcrypt-hashed passwords, token blacklist with a TTL index for logout.
- **Hardening.** Helmet, rate limiting, request size limit, input validation, fail-fast configuration.

## Architecture

```mermaid
sequenceDiagram
  participant C as Client
  participant A as Auth middleware
  participant T as Transaction controller
  participant DB as MongoDB
  C->>A: POST /api/transactions
  A->>T: authenticated user
  T->>T: validate amount, ids, ownership
  T->>DB: claim idempotency key (PENDING)
  T->>DB: BEGIN transaction
  T->>DB: lock source account (write)
  T->>DB: read balance (inside transaction)
  T->>DB: insert DEBIT + CREDIT, mark COMPLETED
  T->>DB: COMMIT
  T-->>C: 201 COMPLETED
```

### Why transfers cannot overdraw

Inside a MongoDB transaction a read sees a snapshot. Two simultaneous transfers could both read a balance of 100. So every transfer first writes to the source account document (`lockVersion` is incremented). Two transfers writing the same document conflict: MongoDB aborts one, Mongoose retries it on a fresh snapshot, and the retry sees the first transfer's ledger rows and fails with "Insufficient balance".

## Data model

| Collection | Purpose | Key fields and indexes |
|---|---|---|
| users | accounts holders | email (unique), password (hashed, hidden), systemUser (immutable, hidden) |
| accounts | a user's account | user, status (ACTIVE/FROZEN/CLOSED), currency, lockVersion |
| transactions | one transfer request | initiatedBy, fromAccount, toAccount, amount, status, idempotencyKey; unique index on (initiatedBy, idempotencyKey) |
| ledgers | immutable debit/credit rows | account, transaction, type, amount |
| tokenblacklists | logged-out tokens | token (unique); TTL index removes rows after 3 days |

## API

| Method and path | Auth | Body | Success | Errors |
|---|---|---|---|---|
| POST /api/auth/register | none | email, name, password (8+ chars) | 201 | 400, 422 duplicate email |
| POST /api/auth/login | none | email, password | 200 | 400, 401 |
| POST /api/auth/logout | optional | none | 200 | none |
| POST /api/accounts | user | none | 201 | 401 |
| GET /api/accounts | user | none | 200 | 401 |
| GET /api/accounts/balance/:accountId | user | none | 200 | 401, 404 |
| POST /api/transactions | user | fromAccount, toAccount, amount, idempotencyKey | 201 new, 200 replay, 202 still processing | 400 invalid, 403 not your account, 409 inactive account or earlier failure, 422 insufficient funds or key reuse |
| POST /api/transactions/system/inital-funds | system user | toAccount, amount, idempotencyKey | 201 new, 200 replay, 202 processing | 400 invalid input, 403 unauthorized system user, 409 inactive account or previous failure, 422 key reuse |
| GET /health | none | none | 200 | none |

`amount` must be a JSON number greater than 0, at most 10,000,000, with at most 2 decimals.

## Run locally

```bash
git clone https://github.com/tejas-cs/Banking-Ledger-System
cd Banking-Ledger-System
npm install
cp .env.example .env      # then fill in MONGO_URL (Atlas, transactions need a replica set) and JWT_SECRET
npm run dev
npm test                  # starts an in-memory MongoDB replica set; the first run downloads a binary
```

Requires Node 20 or newer.

## What I changed after the tutorial

| Problem found | Fix | Proof |
|---|---|---|
| Any user could transfer from any account | ownership check on the source account | tests/ownership.test.js |
| Concurrent transfers could overdraw (10 parallel transfers of 30 from a balance of 100 all succeeded, balance -200) | balance read and debit inside one transaction with a write lock on the source account | tests/concurrency.test.js |
| Amounts like "10", 0.001 and -5 were accepted or caused a 500 | strict amount validation | tests/validation.test.js |
| Idempotency keys were global and a reused key with different data was ignored | keys scoped per user, mismatch returns 422 | tests/idempotency.test.js |
| Cookie flags, no rate limit, no security headers, port hard-coded | HttpOnly/SameSite cookie, Helmet, rate limits, PORT from environment | tests/auth.test.js, tests/security.test.js |


## Known limitations

- Amounts are stored as JavaScript numbers. Production systems store integer minor units (paise) to avoid floating-point error. Validation limits amounts to 2 decimals as a mitigation.
- If the server crashes after a key is claimed but before the transfer finishes, that transaction stays PENDING. A cleanup job would fix this.
- No pagination or transaction history endpoint yet. No refresh tokens.
- The system-user endpoint has a typo in its path (`inital-funds`), kept for compatibility.

## Credits

Originally built by following a tutorial. Everything listed under "What I changed" is my own work.