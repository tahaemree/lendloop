# LendLoop

[![CI](https://github.com/tahaemree/lendloop/actions/workflows/ci.yml/badge.svg)](https://github.com/tahaemree/lendloop/actions/workflows/ci.yml)

LendLoop is a neighborhood tool and equipment lending hub built with **Next.js 16 (App Router)**, **Clerk**, **Convex**, and **n8n**. Neighbors list tools, browse live availability, submit date-bounded borrow requests, approve or decline handoffs, and track overdue items—while n8n handles event-driven loan notifications and scheduled daily overdue reminders over a mutually authenticated HMAC-SHA256 bridge.

---

## Quick Verify (30 Seconds, No External Keys Needed)

You can inspect the UI, verify the bidirectional HMAC contract, and run the full test suite locally without Clerk, Convex, or paid email API keys:

```bash
npm install
npm run verify:hmac   # Verifies real n8n workflow JS against canonical HMAC-SHA256 signing
npm run test:once     # Runs Convex RBAC/HMAC, React UI, n8n workflow, and HTTP sink tests
npm run lint          # ESLint across Next.js, TypeScript, Convex, and scripts
```

- **Interactive Local UI Preview (`/demo`):** Run `npm run dev` and open [http://localhost:3000/demo](http://localhost:3000/demo) to explore the catalog, borrow request flow, owner approvals, and admin automation views immediately using seeded local state—no `.env.local` required.
- **Local Notification Sink:** Run `docker compose up -d`, then `npm run verify:hmac -- --post-sink` and open [http://127.0.0.1:4000/notifications](http://127.0.0.1:4000/notifications) to inspect masked delivery summaries.

---

## Screenshots / Visual Walkthrough

| Public View (`/demo`) | Browse & Filter Tools |
| --- | --- |
| ![Public View (/demo)](docs/screenshots/public-catalog.png) | ![Browse & Filter Tools](docs/screenshots/browse-tools.png) |

| Borrow Request Modal | Admin & Automation Ledger |
| --- | --- |
| ![Borrow Request Modal](docs/screenshots/borrow-modal.png) | ![Admin & Automation Ledger](docs/screenshots/admin-automation.png) |

| Mobile Responsive Browse | |
| --- | --- |
| ![Mobile Responsive Browse](docs/screenshots/mobile-browse.png) | |

---

## Architecture & Data Flow

```mermaid
flowchart LR
    U[Browser / Neighbor] -->|Auth Session| C[Clerk]
    U -->|SSR & App UI| N[Next.js 16 App]
    N -->|Authenticated Queries & Mutations| V[Convex Backend]
    C -->|OIDC JWT - convex template| V

    V -->|"1. Signed POST /webhook/lendloop-loan-events<br/>(CONVEX_TO_N8N_HMAC_SECRET)"| W1[n8n: LendLoop Loan Notifications]
    W1 -->|POST /notify| S[Notification Sink :4000<br/>or Production Email/Chat]

    W2[n8n: LendLoop Overdue Reminders<br/>Daily 09:00 UTC + Manual] -->|"2. Signed GET /api/n8n/overdue-loans<br/>(N8N_TO_CONVEX_HMAC_SECRET)"| V
    W2 -->|POST /notify| S
    W2 -->|"3. Signed POST /api/n8n/overdue-reminders<br/>(idempotencyKey: overdue:loanId:utcDay)"| V

    W1 -.->|On Failure| W3[n8n: LendLoop Error Handler]
    W2 -.->|On Failure| W3
    W3 -->|"4. Signed POST /api/n8n/automation-error<br/>(Sanitized <= 200 chars)"| V
```

---

## Engineering Trade-offs & Decisions

- **`YYYY-MM-DD` UTC date strings + transactional approval re-checks:** Neighborhood tool loans are whole-day bookings. Storing canonical `YYYY-MM-DD` UTC strings avoids local-DST off-by-one bugs during overdue comparisons (`endDate < todayUTC`), while `loans:approve` re-checks overlapping `approved` date ranges inside the Convex mutation transaction to prevent concurrent double-booking.
- **`automationEvents` outbox + `overdue:${loanId}:${utcDay}` idempotency:** Mutations write an `automationEvents` record and schedule an async Convex action (`ctx.scheduler.runAfter(0, ...)`) instead of blocking database commits on external HTTP calls. Scheduled overdue reminders write back with deterministic `overdue:${loanId}:${utcDay}` keys so retries never double-notify or double-increment `reminderCount`.
- **Bounded `.take(100)` / `.take(200)` / `.take(500)` queries over premature cursor pagination:** At neighborhood/community scale, bounded indexed reads (`.take(100)` for loan lists, `.take(200)` for the admin ledger/audit view, `.take(500)` for the tool catalog) keep latency predictable and reactive UI state simple without cursor invalidation bugs; switching any list query to Convex `paginationOptsValidator` later is localized to one function.
- **Diagnosing & fixing n8n's `rawBody` / `pairedItem` runtime traps:** Under filesystem binary storage mode (`N8N_DEFAULT_BINARY_DATA_MODE=filesystem`), n8n moves webhook `rawBody` buffers out of inline `item.binary.data.data` and onto disk, which silently broke base64 decoding until we switched `Prepare Verification` to `await this.helpers.getBinaryDataBuffer(idx, 'data')` (keeping inline base64 and `rawBody` as fallbacks). Similarly, downstream HTTP Request nodes replace `$json` and drop implicit pairing unless upstream Code nodes return explicit `pairedItem: { item: idx }` mappings and `Respond 200 OK` reads `$('Format Minimal Notification').first().json.eventId`—both behaviors are locked in by [n8n workflow tests](n8n/__tests__/workflows.test.ts).
- **Partial-batch isolation (`continueErrorOutput`):** `Send Overdue Reminder` and `Record Overdue Reminder` use `onError: "continueErrorOutput"`, wiring failed items (output `1`) into `Sanitize Item Error -> Sign Item Error HMAC -> Report Item Error to Convex` so a transient failure on loan #5 never aborts write-back for loans #1–4 that already delivered and still reports the sanitized error to Convex.

---

## PII & Data-Boundary Matrix

| Boundary | Exposed Fields | Stripped / Protected | Replay / Auth Guard | HIPAA / Healthcare Adaptation |
| --- | --- | --- | --- | --- |
| **Public `/` (`listPublicAvailable`)** | `{ _id, name, category }` for tools available today | Owner/borrower IDs, names, emails, descriptions, notes, loan history | Unauthenticated read-only projection | Expose only de-identified equipment/slot SKU & availability status; zero patient or clinician identifiers |
| **Authenticated Convex (`src/` <-> `convex/`)** | Tool catalog, owner/borrower `displayName`, loan dates, user's own loans, admin audit ledger | Unrelated users' emails, Clerk internal metadata | Verified Clerk OIDC JWT (`convex` preset) + server-side RBAC (`user`, `isTrustedLender`, `admin`) | Enforce tenant/facility scoping, session timeouts, and BAA-covered identity/database providers |
| **Convex -> n8n (`POST /webhook/lendloop-loan-events`)** | `eventId`, `idempotencyKey`, `eventType`, `loanId`, `toolName`, dates, recipient role/name/email, `actorDisplayName` | Clerk IDs, free-text borrower notes, unrelated user records | `CONVEX_TO_N8N_HMAC_SECRET` + `<= 300s` replay window + constant-time XOR | Replace `recipientEmail`/`actorDisplayName` with opaque recipient tokens; resolve contact channels only inside a BAA-covered delivery service |
| **n8n Error Handler -> Convex (`POST /api/n8n/automation-error`)** | `workflowName`, `executionId`, sanitized `summary` & `errorDetail` (`<= 200` chars), `idempotencyKey` | `Bearer` tokens, `X-LendLoop-*` headers, `token`/`secret`/`password` pairs, 64-char hex digests | `N8N_TO_CONVEX_HMAC_SECRET` + server-side `sanitizeLogText` | Never include payload bodies, free-text clinical notes, or patient identifiers in error strings; enforce encrypted log retention + TTL |
| **Local Notification Sink (`POST /notify`, `GET /notifications`)** | Masked email (`a***@example.com`), `eventType`, `loanId`, `toolName`, `subject`, `message` | Full recipient email in `GET /notifications` & stdout logs | Bound to `127.0.0.1` in `docker-compose.yml`; `64 KB` body cap + `10s` request timeout; non-root `USER node` | Disable inspectable echo sinks entirely; route via BAA-signed transactional messaging with strict TTL |

---

## Bidirectional HMAC-SHA256 Contract

Every automated request between Convex and n8n shares the signing contract in [`convex/lib/hmac.ts`](convex/lib/hmac.ts):

- **Headers:** `X-LendLoop-Timestamp` (Unix epoch seconds) and `X-LendLoop-Signature` (lowercase 64-char hex HMAC-SHA256, no `sha256=` prefix).
- **Canonical String:** `${timestamp}.${METHOD}.${pathname}.${rawBody}` (`""` body for `GET /api/n8n/overdue-loans`; exact UTF-8 JSON bytes via `rawBody: true` inbound and `contentType: "raw"` outbound).
- **Replay Window & Verification:** Both sides enforce `Math.abs(nowSec - tsSec) <= 300` and compare digests with constant-time 32-byte XOR accumulation.
- **Zero-Secret Exports:** Code nodes never call `require('crypto')`; HMACs are computed exclusively by n8n's native **Crypto (v2)** node using encrypted credentials (`LendLoop Inbound HMAC` and `LendLoop Outbound HMAC`).

---

## What I Would Change to Run This in Production

- **Pin by Immutable Image Digest:** [`docker-compose.yml`](docker-compose.yml) pins `n8nio/n8n:2.49.9`; in production, pin by `@sha256:...` digest and automate upgrades through Renovate or Dependabot.
- **Lock Down n8n Node Environment Access:** Flip `N8N_BLOCK_ENV_ACCESS_IN_NODE=true` and move non-secret URLs into n8n **Variables** (`$vars.*`) instead of reading container `$env` in expressions.
- **Transactional Email Provider:** Replace `notification-sink` with **Resend** or **AWS SES** using verified sending domains (SPF, DKIM, DMARC), bounce/complaint webhooks, and per-user notification opt-outs.
- **Dead-Letter Queue & Out-of-Band Alerting:** Route deliveries that exhaust retries to a dead-letter queue and alert via **Slack / PagerDuty** so a Convex outage never drops error visibility.
- **Edge Rate Limiting & WAF:** Enforce per-IP/route rate limits and payload caps in front of public pages, n8n `/webhook/*`, and Convex HTTP endpoints to blunt replay-window flooding.
- **KMS Secret Management & Dual-Key Rotation:** Store HMAC keys and `N8N_ENCRYPTION_KEY` in AWS Secrets Manager / Vault and accept primary + secondary secrets during rotation windows.
- **Audit Retention & PII Governance:** Schedule TTL/anonymization jobs for `automationEvents` and departed user records, separating delivery logs from domain audit history.
- **Live Playwright E2E in CI:** Extend [`.github/workflows/ci.yml`](.github/workflows/ci.yml) with Playwright end-to-end tests running against ephemeral Clerk/Convex staging environments using scoped staging secrets.

---

## Repository Structure

```text
lendloop/
├── .github/workflows/ci.yml       # CI: tsc, Convex tsc, ESLint, server check, verify:hmac, Vitest, build, compose
├── convex/                        # Schema, RBAC auth helpers, mutations, HTTP router (/api/n8n/*), HMAC verifier
├── src/                           # Next.js 16 App Router UI, /demo preview, Clerk/Convex providers
├── n8n/
│   ├── workflows/                 # 3 zero-secret importable n8n workflow JSONs
│   ├── notification-sink/         # Non-root ESM HTTP echo receiver (masked email summaries)
│   └── __tests__/                 # Cross-layer n8n workflow & sink server tests
├── scripts/verify-hmac.mjs        # Zero-dep CLI verifier for inbound/outbound HMAC & optional --post-sink
├── docker-compose.yml             # Loopback-bound n8nio/n8n:2.49.9 (:5678) + notification-sink (:4000)
├── .env.example                   # Complete env template (Next.js, Docker/n8n, Convex)
└── README.md
```

---

<details>
<summary><strong>Local Setup Guide (Full Clerk + Convex + Docker n8n Stack)</strong></summary>

### Prerequisites
- **Node.js 24 LTS** (or 22+) and **npm**
- **Docker** and **Docker Compose** (v2)
- A **Clerk** application and a **Convex** project (`npx convex dev`)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Clerk & Next.js (`.env.local`)
1. Copy [`.env.example`](.env.example) to `.env.local` and fill in `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
2. In the **Clerk Dashboard**, create a **JWT Template** using the built-in **Convex** preset template (do **not** use a Blank template—the Convex preset ensures `name` and `email` claims are included in the token) and copy its **Issuer URL** (`https://your-instance.clerk.accounts.dev`).

### 3. Initialize Convex & Generate HMAC Secrets
Run Convex dev to link your deployment and set `NEXT_PUBLIC_CONVEX_URL` in `.env.local`:
```bash
npx convex dev
```

Generate three distinct 32-byte hex keys:
```bash
openssl rand -hex 32   # CONVEX_TO_N8N_HMAC_SECRET (Convex -> n8n)
openssl rand -hex 32   # N8N_TO_CONVEX_HMAC_SECRET (n8n -> Convex)
openssl rand -hex 32   # N8N_ENCRYPTION_KEY (Docker n8n credential encryption)
```

Set the Convex deployment environment variables:
```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN "https://your-instance.clerk.accounts.dev"
npx convex env set CONVEX_TO_N8N_HMAC_SECRET "<inbound-64-char-hex>"
npx convex env set N8N_TO_CONVEX_HMAC_SECRET "<outbound-64-char-hex>"
npx convex env set N8N_LOAN_WEBHOOK_URL "http://localhost:5678/webhook/lendloop-loan-events"
```

> **Convex Cloud -> Local Docker n8n:** Convex Cloud's outbound `fetch()` cannot reach `localhost:5678`. To test live Convex -> n8n webhooks against local Docker, expose port `5678` via a tunnel (e.g., `ngrok http 5678` or `cloudflared tunnel --url http://localhost:5678`) and set `N8N_LOAN_WEBHOOK_URL=https://<tunnel-host>/webhook/lendloop-loan-events` (with `N8N_WEBHOOK_URL=https://<tunnel-host>/` in `.env`). Because `parsedUrl.pathname` stays `/webhook/lendloop-loan-events`, the HMAC signature matches automatically.

### 4. Start n8n & Notification Sink with Docker
Create `.env` in the repository root alongside [`docker-compose.yml`](docker-compose.yml):
```bash
N8N_ENCRYPTION_KEY=<encryption-64-char-hex>
N8N_HOST=localhost
N8N_PROTOCOL=http
N8N_WEBHOOK_URL=http://localhost:5678/
LENDLOOP_CONVEX_SITE_URL=https://<your-deployment>.convex.site
LENDLOOP_NOTIFICATION_SINK_URL=http://notification-sink:4000/notify
```
> Use your Convex **`.convex.site`** HTTP Actions URL for `LENDLOOP_CONVEX_SITE_URL` (not `.convex.cloud`).

Start both services (bound strictly to `127.0.0.1`):
```bash
docker compose up -d
```
- n8n UI: [http://127.0.0.1:5678](http://127.0.0.1:5678)
- Notification Sink inspector: [http://127.0.0.1:4000/notifications](http://127.0.0.1:4000/notifications)

### 5. Configure n8n Credentials & Import Workflows
1. Create two **Crypto** credentials in n8n (*Credentials -> Add Credential -> Crypto*):
   - **`LendLoop Inbound HMAC`** -> Hmac Secret = `CONVEX_TO_N8N_HMAC_SECRET`
   - **`LendLoop Outbound HMAC`** -> Hmac Secret = `N8N_TO_CONVEX_HMAC_SECRET`
2. Import all 3 JSONs from `n8n/workflows/` (also mounted at `/home/node/lendloop-workflows` in the container):
   - [`n8n/workflows/lendloop-error-handler.json`](n8n/workflows/lendloop-error-handler.json) (**LendLoop Error Handler**)
   - [`n8n/workflows/lendloop-loan-notifications.json`](n8n/workflows/lendloop-loan-notifications.json) (**LendLoop Loan Notifications**)
   - [`n8n/workflows/lendloop-overdue-reminders.json`](n8n/workflows/lendloop-overdue-reminders.json) (**LendLoop Overdue Reminders**)
3. Bind credentials, link the Error Workflow, and activate:
   - In **LendLoop Error Handler**: select `LendLoop Outbound HMAC` on `Sign Error Report` and save.
   - In **LendLoop Loan Notifications**: select `LendLoop Inbound HMAC` on `Compute Inbound HMAC`, set **Workflow Settings -> Error Workflow** to **`LendLoop Error Handler`**, and **Activate**.
   - In **LendLoop Overdue Reminders**: select `LendLoop Outbound HMAC` on `Sign GET Request`, `Sign Write-Back POST`, and **`Sign Item Error HMAC`**, set **Workflow Settings -> Error Workflow** to **`LendLoop Error Handler`**, and **Activate** (`09:00 UTC` daily schedule, or run manually via **Manual Trigger**).

> **Important (Production vs. Test Webhook URL):** Point `N8N_LOAN_WEBHOOK_URL` at n8n's **Production** URL (`/webhook/lendloop-loan-events`) with the workflow activated. Calling `/webhook-test/lendloop-loan-events` returns `401 Unauthorized` because the HMAC canonical string binds `/webhook/lendloop-loan-events`.

### 6. Run Next.js & Promote an Admin User
```bash
npm run dev
```
Sign in at [http://localhost:3000](http://localhost:3000), then grant `admin` via env bootstrap or internal mutation:
```bash
# Option A: Env bootstrap applied on syncCurrentUser
npx convex env set ADMIN_CLERK_USER_IDS "user_yourClerkId"
# or: npx convex env set ADMIN_EMAILS "you@example.com"

# Option B: Direct internal mutation
npx convex run users:promoteAdminByClerkId '{"clerkId":"user_yourClerkId"}'

# Optional: Seed demo neighborhood tools & sample loan states
npx convex run seed:seedDemoNeighborhood
```

> **Note on Admin Demotion:** Removing an ID or email from `ADMIN_CLERK_USER_IDS` / `ADMIN_EMAILS` does not automatically demote existing admins (`users:syncCurrentUser` preserves existing roles); run `npx convex run users:demoteAdminByClerkId '{"clerkId":"user_yourClerkId"}'` to revoke admin access.

### 7. Verify Deliveries Locally
```bash
npm run verify:hmac -- --post-sink
curl http://127.0.0.1:4000/notifications
docker compose logs -f notification-sink
```

</details>

<details>
<summary><strong>Environment Variables Reference</strong></summary>

| Variable | Where Set | Required | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | Yes | Clerk frontend publishable key |
| `CLERK_SECRET_KEY` | `.env.local` | Yes | Clerk backend secret key |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | `.env.local` | No | Sign-in route (`/sign-in`) |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | `.env.local` | No | Sign-up route (`/sign-up`) |
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` | Yes | Convex deployment URL (`*.convex.cloud`) |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex Env | Yes | Clerk JWT issuer domain matching the `convex` JWT template |
| `CONVEX_TO_N8N_HMAC_SECRET` | Convex Env | Yes | 64-char hex secret for signing Convex -> n8n webhooks |
| `N8N_TO_CONVEX_HMAC_SECRET` | Convex Env | Yes | Distinct 64-char hex secret for verifying n8n -> Convex HTTP calls |
| `N8N_LOAN_WEBHOOK_URL` | Convex Env | Yes | Full URL to n8n `POST /webhook/lendloop-loan-events` |
| `ADMIN_CLERK_USER_IDS` | Convex Env | No | Comma-separated Clerk user IDs auto-promoted to `admin` on sync |
| `ADMIN_EMAILS` | Convex Env | No | Comma-separated verified emails auto-promoted to `admin` on sync |
| `N8N_ENCRYPTION_KEY` | `.env` (Docker) | Yes | Key used by n8n to encrypt stored credentials at rest |
| `N8N_HOST` / `N8N_PROTOCOL` | `.env` (Docker) | No | Host/protocol advertised by n8n (defaults: `localhost`, `http`) |
| `N8N_WEBHOOK_URL` | `.env` (Docker) | No | Base external URL for n8n webhooks (defaults to `http://localhost:5678/`) |
| `LENDLOOP_CONVEX_SITE_URL` | `.env` (Docker) | Yes | Convex HTTP Actions base URL (`https://<deployment>.convex.site`) |
| `LENDLOOP_NOTIFICATION_SINK_URL` | `.env` (Docker) | Yes | Notification receiver URL (defaults to `http://notification-sink:4000/notify`) |

</details>

---

## Verification & Tests

All checks below run without external Clerk, Convex, or n8n credentials and are enforced on `push` to `main` and `pull_request` via [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

```bash
npx tsc --noEmit
npx tsc --noEmit -p convex/tsconfig.json
npm run lint
node --check n8n/notification-sink/server.mjs
npm run verify:hmac
npm run test:once
npm run build
docker compose config --quiet
```
