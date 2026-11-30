# LendLoop

LendLoop is a neighborhood tool and equipment lending hub built with **Next.js (App Router)**, **Clerk**, **Convex**, and **n8n**. Neighbors can list tools, browse available equipment, request date-bounded loans, approve or decline incoming requests, and track active/overdue loans—while n8n handles event-driven loan notifications and scheduled daily overdue reminders over a mutually authenticated HMAC-SHA256 bridge.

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

### Key Boundaries
- **Public vs. Authenticated Convex Queries:** Unauthenticated visitors on `/` only receive a minimal projection (`{ _id, name, category }`) of tools available today (`tools:listPublicAvailable`). Owner identities, borrower identities, notes, and loan histories are never exposed without an authenticated Clerk JWT validated in Convex.
- **Role-Based Access Control (RBAC):** Enforced server-side inside Convex functions (`user`, `isTrustedLender`, `admin`), never by client UI state alone.
- **Bidirectional Automation Bridge:** Convex and n8n authenticate every request in both directions using **direction-scoped HMAC-SHA256 secrets**, canonical request signing, and a strict **300-second replay window**.

---

## Repository Structure

```text
lendloop/
├── convex/                        # Convex schema, RBAC auth helpers, domain mutations & HTTP router
│   ├── http.ts                    # Inbound n8n HTTP actions (/api/n8n/*)
│   ├── webhooks.ts                # Outbound signed webhook action (Convex -> n8n)
│   ├── automation.ts              # Overdue digest, idempotent reminder write-back, error logging
│   ├── users.ts                   # Clerk user sync & admin promotion
│   └── lib/hmac.ts                # WebCrypto HMAC-SHA256 + constant-time hex comparison
├── src/                           # Next.js 16 App Router UI & Clerk/Convex providers
├── n8n/
│   ├── workflows/
│   │   ├── lendloop-loan-notifications.json
│   │   ├── lendloop-overdue-reminders.json
│   │   └── lendloop-error-handler.json
│   └── notification-sink/         # Lightweight local HTTP echo receiver for verifying deliveries
├── docker-compose.yml             # Local n8n (:5678) + notification-sink (:4000)
├── .env.example                   # Complete environment template (Next.js, Docker/n8n, Convex)
└── README.md
```

---

## Local Setup Guide

### Prerequisites
- **Node.js 20+** and **npm**
- **Docker** and **Docker Compose** (v2)
- A **Clerk** application (free dev instance)
- A **Convex** project (`npx convex dev`)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Clerk & Next.js (`.env.local`)
1. Copy the template values for the Next.js app into `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. In the **Clerk Dashboard**:
   - Copy your **Publishable Key** and **Secret Key** into `.env.local` (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`).
   - Create a **JWT Template** using the built-in **Convex** preset template (do **not** use a Blank template—the Convex preset ensures `name` and `email` claims are included in the token) and note its **Issuer URL** (e.g., `https://your-instance.clerk.accounts.dev`).

### 3. Initialize Convex & Generate HMAC Secrets
Start Convex dev to create/link your deployment and obtain `NEXT_PUBLIC_CONVEX_URL` (put this in `.env.local`):
```bash
npx convex dev
```

Generate **two separate** 32-byte (64-char hex) secrets—one per traffic direction:
```bash
# 1) Inbound to n8n (Convex -> n8n)
openssl rand -hex 32

# 2) Outbound from n8n (n8n -> Convex)
openssl rand -hex 32

# 3) n8n credential encryption key for Docker
openssl rand -hex 32
```

Set the Convex deployment environment variables (in a separate terminal while `npx convex dev` is running, or via the Convex dashboard):
```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN "https://your-instance.clerk.accounts.dev"
npx convex env set CONVEX_TO_N8N_HMAC_SECRET "<inbound-64-char-hex>"
npx convex env set N8N_TO_CONVEX_HMAC_SECRET "<outbound-64-char-hex>"
npx convex env set N8N_LOAN_WEBHOOK_URL "http://localhost:5678/webhook/lendloop-loan-events"
```

> **Note for Convex Cloud -> Local Docker n8n:** Because `convex/webhooks.ts` executes outbound `fetch()` from Convex's cloud runtime, Convex Cloud cannot reach `http://localhost:5678` directly. When testing live Convex -> n8n webhooks against local Docker, expose port `5678` with a tunnel (e.g., `ngrok http 5678` or `cloudflared tunnel --url http://localhost:5678`) and set `N8N_LOAN_WEBHOOK_URL` to `https://<your-tunnel-host>/webhook/lendloop-loan-events` (and `N8N_WEBHOOK_URL=https://<your-tunnel-host>/` in `.env`). Note that `parsedUrl.pathname` remains `/webhook/lendloop-loan-events`, so the HMAC signature matches automatically.

### 4. Start n8n & Notification Sink with Docker
Create `.env` in the repository root for Docker Compose (keep `.env` out of git—`.gitignore` already ignores it):
```bash
# Required in .env alongside docker-compose.yml:
N8N_ENCRYPTION_KEY=<encryption-64-char-hex>
N8N_HOST=localhost
N8N_PROTOCOL=http
N8N_WEBHOOK_URL=http://localhost:5678/
LENDLOOP_CONVEX_SITE_URL=https://<your-deployment>.convex.site
LENDLOOP_NOTIFICATION_SINK_URL=http://notification-sink:4000/notify
```
> **Important:** `LENDLOOP_CONVEX_SITE_URL` must use your Convex **`.convex.site`** HTTP Actions URL (not `.convex.cloud`).

Start the automation stack:
```bash
docker compose up -d
```
- n8n UI: [http://localhost:5678](http://localhost:5678)
- Notification Sink inspector: [http://localhost:4000/notifications](http://localhost:4000/notifications)

### 5. Configure n8n Credentials & Import Workflows

All 3 workflow JSON files in `n8n/workflows/` contain **zero hardcoded secrets**. After opening n8n at `http://localhost:5678` and completing initial owner setup:

1. **Create the two Crypto credentials** (*Settings / Credentials -> Add Credential -> Crypto*):
   - Credential 1:
     - **Name:** `LendLoop Inbound HMAC`
     - **Hmac Secret:** paste the exact value of `CONVEX_TO_N8N_HMAC_SECRET`
   - Credential 2:
     - **Name:** `LendLoop Outbound HMAC`
     - **Hmac Secret:** paste the exact value of `N8N_TO_CONVEX_HMAC_SECRET`

2. **Import all 3 workflow files** (*Workflows -> Add workflow -> Import from File*, or copy from `/home/node/lendloop-workflows` inside the container):
   1. `n8n/workflows/lendloop-error-handler.json` (**LendLoop Error Handler**)
   2. `n8n/workflows/lendloop-loan-notifications.json` (**LendLoop Loan Notifications**)
   3. `n8n/workflows/lendloop-overdue-reminders.json` (**LendLoop Overdue Reminders**)

3. **Bind credentials & link the Error Workflow:**
   - Open **LendLoop Error Handler**: select credential `LendLoop Outbound HMAC` in the `Sign Error Report` Crypto node, and save.
   - Open **LendLoop Loan Notifications**:
     - Select `LendLoop Inbound HMAC` in the `Compute Inbound HMAC` Crypto node.
     - Open **Workflow Settings (`...` -> Settings) -> Error Workflow** and select **`LendLoop Error Handler`** (n8n assigns numeric/string IDs on import, so linking by name in the UI binds the real workflow ID).
     - **Activate** (toggle **Active / Publish**) so the **Production** webhook `/webhook/lendloop-loan-events` is live.
     - > **Important (Production vs. Test Webhook URL):** Always point `N8N_LOAN_WEBHOOK_URL` at n8n's **Production** URL (`/webhook/lendloop-loan-events`) with the workflow activated. Sending requests to n8n's **Test** URL (`/webhook-test/lendloop-loan-events`) will return `401 Unauthorized` because the HMAC canonical signature specifically binds the `/webhook/lendloop-loan-events` pathname.
   - Open **LendLoop Overdue Reminders**:
     - Select `LendLoop Outbound HMAC` in both `Sign GET Request` and `Sign Write-Back POST` Crypto nodes.
     - Open **Workflow Settings -> Error Workflow** and select **`LendLoop Error Handler`**.
     - **Activate** so the daily `09:00 UTC` schedule is armed (you can also trigger it on demand via the **Manual Trigger** node).

### 6. Run Next.js & Promote an Admin User
Start the Next.js development server:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000), sign in via Clerk so `users:syncCurrentUser` creates your Convex user record, and promote your account to `admin` using either:
- **Option A (Env bootstrap on sync):**
  ```bash
  npx convex env set ADMIN_CLERK_USER_IDS "user_yourClerkId"
  # or by verified email:
  npx convex env set ADMIN_EMAILS "you@example.com"
  ```
  Then refresh the app so `syncCurrentUser` applies the `admin` role.
- **Option B (Direct internal mutation):**
  ```bash
  npx convex run users:promoteAdminByClerkId '{"clerkId":"user_yourClerkId"}'
  ```
- **Optional — Seed Demo Neighborhood Data:**
  ```bash
  npx convex run seed:seedDemoNeighborhood
  ```

### 7. Verify Notification Deliveries Locally
- Trigger any loan action in LendLoop (create, approve, decline, return) or click **Test workflow** on **LendLoop Overdue Reminders** in n8n.
- Inspect delivered payloads without any external email/Slack keys:
  ```bash
  curl http://localhost:4000/notifications
  ```
  Or stream live logs:
  ```bash
  docker compose logs -f notification-sink
  ```

---

## Verification & Tests

Run the local quality checks and test suite without needing external Clerk, Convex, or n8n credentials (also enforced automatically on `push` to `main` and `pull_request` via [`.github/workflows/ci.yml`](.github/workflows/ci.yml)):

```bash
# 1. Typecheck Next.js, tests, and Convex backend
npx tsc --noEmit
npx tsc --noEmit -p convex/tsconfig.json

# 2. ESLint across the repository
npm run lint

# 3. Vitest suite: Convex RBAC/domain/HMAC tests, React component tests,
#    and n8n workflow JSON cross-layer runtime contract tests (n8n/__tests__/workflows.test.ts)
npm run test:once

# 4. Production Next.js build verification
npm run build
```

---

## Environment Variables Reference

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

---

## Bidirectional HMAC-SHA256 Contract

Every automated HTTP request between Convex and n8n follows one canonical signing contract (`convex/lib/hmac.ts`):

- **Headers:**
  - `X-LendLoop-Timestamp`: Unix epoch seconds string (e.g., `"1764531600"`)
  - `X-LendLoop-Signature`: lowercase 64-character hex HMAC-SHA256 digest (raw hex, no `sha256=` prefix)
- **Canonical String:**
  ```text
  ${timestamp}.${METHOD}.${pathname}.${rawBody}
  ```
  - For `GET /api/n8n/overdue-loans`, `rawBody` is empty (`""`), producing `${ts}.GET./api/n8n/overdue-loans.`.
  - For `POST`, `rawBody` is the exact UTF-8 JSON payload bytes (`rawBody: true` on the n8n Webhook trigger; `contentType: "raw"` on outbound n8n HTTP Request nodes so no re-serialization alters whitespace or key ordering).
- **Replay Window:** Both sides reject requests where `Math.abs(nowSec - tsSec) > 300` (5 minutes) with HTTP `401`.
- **Constant-Time Verification:** Both Convex (`constantTimeEqualHex` in `convex/lib/hmac.ts`) and n8n (`Verify Signature Constant-Time` Code node) decode 64-char hex digests into 32-byte arrays and perform full-length XOR accumulation (`diff |= bytesA[i] ^ bytesB[i]`) without early returns.
- **No `require('crypto')` in Code Nodes:** All HMAC generation inside n8n runs through n8n's native **`Crypto` (v2)** node backed by encrypted n8n credentials (`LendLoop Inbound HMAC` and `LendLoop Outbound HMAC`).

---

## Security & Data-Minimization Decisions

1. **Minimal Public Projection:** `tools:listPublicAvailable` strips owner IDs, display names, emails, descriptions, and loan history, returning only `{ _id, name, category }` for tools available today.
2. **Server-Side Convex RBAC:** All mutations and non-public queries validate Clerk JWTs via `ctx.auth.getUserIdentity()` and enforce ownership, `isTrustedLender`, or `admin` checks inside Convex.
3. **Direction-Scoped Secrets:** Compromising an inbound or outbound endpoint does not grant signing authority in the reverse direction (`CONVEX_TO_N8N_HMAC_SECRET` != `N8N_TO_CONVEX_HMAC_SECRET`).
4. **Zero-Secret Exported Workflows:** Workflow JSONs contain no inline keys, tokens, or `$env` secret lookups. Secrets live exclusively in Convex env vars and n8n's encrypted credential store.
5. **Payload Minimization:** Loan event webhooks and overdue digests include only the fields needed to render notifications (`loanId`, `toolName`, dates, display names, recipient email/role)—never Clerk IDs, internal notes, or unrelated user records.
6. **Idempotent Automation Ledger:** Overdue reminder write-backs use `overdue:${loanId}:${utcDay}` against an indexed `automationEvents.by_idempotency_key` table, preventing duplicate reminders or double-incremented `reminderCount` on retries.
7. **Sanitized Error Reporting:** `LendLoop Error Handler` strips `Bearer` tokens, signature/auth headers, and 64-char hex strings and truncates error messages to `<= 200` characters before posting to `/api/n8n/automation-error` (which applies a second server-side sanitizer in `convex/lib/sanitize.ts`).

---

## What I Would Change to Run This in Production

- **Pin Container Image Versions:** Pin an explicit, verified `n8nio/n8n:<version>` image tag (and digest) in `docker-compose.yml` / deployment manifests instead of `:latest` so node upgrades cannot introduce unexpected schema or sandbox changes.
- **Lock Down n8n Node Environment Access:** Set `N8N_BLOCK_ENV_ACCESS_IN_NODE=true` and store non-secret base URLs in n8n **Variables** (`$vars.*`) or a dedicated secrets manager rather than exposing container `$env` inside expressions.
- **Transactional Email / Messaging Provider:** Replace `notification-sink` with **Resend** or **AWS SES** using a verified sending domain (SPF, DKIM, DMARC) and bounce/complaint webhooks, plus an opt-out/preference check per neighbor.
- **Dead-Letter Queue & Out-of-Band Alerting:** Route permanently failed notifications (after retry exhaustion) to a dead-letter queue and page on-call via **Slack / PagerDuty** so an outage in Convex itself does not silently drop error alerts.
- **Rate Limiting & Edge WAF:** Add rate limiting and payload size caps in front of public pages, n8n webhook endpoints (`/webhook/*`), and Convex HTTP routes to mitigate replay-window flooding and denial-of-wallet attacks.
- **Secret Rotation & KMS:** Manage HMAC keys and `N8N_ENCRYPTION_KEY` in a cloud KMS/Secrets Manager (AWS Secrets Manager, Vault, Doppler) and support dual-secret verification during rotation windows to eliminate downtime.
- **Audit-Log Retention & PII Governance:** Add scheduled TTL/anonymization jobs for `automationEvents` and user emails (GDPR/deletion compliance), and separate email delivery logs from application audit records.
- **CI/CD & End-to-End Verification:** Add a GitHub Actions pipeline running TypeScript checks, ESLint, `vitest` unit/Convex integration tests, **Playwright** E2E flows against ephemeral Clerk/Convex test environments, and JSON schema validation for exported n8n workflows.
