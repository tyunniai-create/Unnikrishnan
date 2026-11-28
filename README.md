# SOLAS BA Cascade Estimator

Secure, role-based web application for engineering sizing, pricing, and commercial quotation generation of **Breathing Air (BA) Cascade Systems to Saudi Aramco Specification** for offshore rigs and marine vessels.

Built to replace spreadsheet-based estimation workbooks and protect confidential pricing IP, unit landed costs, mark-ups, gross profit margins, and engineering quantity rules strictly on the server.

---

## Architecture Overview

- **Frontend (`/src`)**: React 19 + TypeScript + Vite + Tailwind CSS v4. Contains **zero** pricing data, landed costs, mark-ups, engineering constants, or calculation formulas. Communicates exclusively with authenticated `/api/*` endpoints using role-scoped DTOs.
- **Backend (`/server`, `server.ts`)**: Express 4 + TypeScript server executing all technical sizing, BOQ quantity rules, costing, mark-up pricing, RBAC enforcement, audit logging, and server-side flattened PDF/ZIP generation (`pdfkit` + `qrcode` + `jszip`).
- **Database (`/src/db`)**: PostgreSQL (Google Cloud SQL) managed with Drizzle ORM across 14 normalized tables (`users`, `user_sessions`, `customers`, `price_categories`, `price_items`, `price_history`, `system_settings`, `common_manifold_locations`, `regulator_rules`, `quantity_rules`, `quotations`, `quotation_boq_lines`, `pdf_documents`, `audit_logs`).
- **Authentication & RBAC**:
  - Email + strong password policy (`scrypt` salted hashes), account lockout (5 failed attempts → 15 min), 30-minute idle session timeout, and mandatory RFC 6238 TOTP 2FA (AES-256-GCM encrypted secrets) for `SUPER_ADMIN` and `PRICING_MANAGER`.
  - Optional Firebase Google Sign-In (`firebase` / `firebase-admin`).
  - Session Bearer tokens are stored strictly in browser memory (never `localStorage` or `sessionStorage`).

---

## Role-Based Access Control (RBAC)

| Role | Capabilities | Cost / Mark-up / GP Access |
|---|---|---|
| `SUPER_ADMIN` | Full access: users, Price Master, mark-ups, freight/customs/SASO/handling %, engineering & quantity rules, branding/settings, audit logs, quotations, approvals, internal cost PDF | Yes |
| `PRICING_MANAGER` | Edits Price Master, mark-ups, cost factors, and BOQ quantity overrides; views quotations and internal cost/margin reports | Yes |
| `SALES_ENGINEER` | Creates/edits projects and revisions, runs server sizing, downloads customer Technical/Commercial/Standalone PDFs and ZIPs, emails customers | **Never** (stripped in backend DTOs; `403` on admin/internal endpoints) |
| `VIEWER_APPROVER` | Views and approves/rejects quotations and downloads customer PDFs; cannot edit inputs or pricing | **Never** (stripped in backend DTOs; `403` on admin/internal endpoints) |

---

## Security & Confidentiality Controls

1. **Zero Client Pricing IP**: All calculation logic lives under `/server/engine/`. Production bundle scanning verifies zero leaked costs, mark-ups, or engineering constants in `dist/assets/*.js`.
2. **Role-Scoped DTOs**: `serializeQuotationForRole()` returns `SalesQuotationDTO` (no `unitLandedCost`, `markupPct`, `grossProfit`, `marginPct`, or internal summary) for `SALES_ENGINEER` and `VIEWER_APPROVER`.
3. **Flattened Server-Side PDFs**: Generated via `pdfkit` with no embedded form fields or data layers, branded header/footer, page `X of Y`, unique quotation number, SHA-256 authenticity hash + QR code (`/api/verify/:hash`), and optional password / edit-lock (`printing: highResolution`, `modifying: false`).
4. **Watermarked Internal Cost Sheet**: Restricted to `SUPER_ADMIN` and `PRICING_MANAGER` with a diagonal `CONFIDENTIAL – INTERNAL USE ONLY` watermark including downloader name and UTC timestamp.
5. **Immutable Audit Trail**: Append-only `audit_logs` table recording logins, failed logins, TOTP events, calculations, quotation creations/revisions/approvals, quantity overrides, PDF downloads, emails, and Price Master / Rule / Settings changes (old value → new value + IP).

---

## Environment Configuration

Copy `.env.example` to `.env` and configure:

- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` (plus `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` for schema pushes)
- `APP_URL`: Public application URL used in QR verification links
- `SESSION_SECRET`: Strong random 32+ byte secret for HMAC session signing and TOTP encryption (recommended in production)
- `ADMIN_BOOTSTRAP_PASSWORD` (optional): Allows initial Super Admin setup via first-run screen
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (optional): Enables direct quotation email dispatch

---

## Local Development & Verification

```bash
# Install dependencies
npm install

# Run unit & golden-file regression tests (10/10 Aramco spec benchmarks + crypto + DTO isolation)
npm test

# Start full-stack dev server (Express + Vite on port 3000)
npm run dev

# Build for production
npm run build

# Start production server
npm start
```

---

## Self-Hosted Docker Deployment

A production-ready `docker-compose.yml` is included for deploying the Node.js application alongside PostgreSQL (with persistent volume storage):

```bash
docker compose up -d --build
```

Ensure TLS termination (Nginx, Caddy, or cloud load balancer) is placed in front of port `3000` with HTTPS enforced and nightly encrypted `pg_dump` backups scheduled.

---

## First-Run Quick Guide

1. **Super Admin Claim**: On first launch against a fresh database, complete the **Initial Super Admin Setup** form, then scan the generated TOTP QR code with Google Authenticator / Microsoft Authenticator to activate mandatory 2FA.
2. **Estimation Workflow**: Navigate to **New Estimation**, fill in the yellow project input fields across the 8 steps (live server preview updates automatically), and click **Save & Generate Quotation**.
3. **PDF & Verification**: From any Quotation Detail page, download Customer Technical, Customer Commercial, Combined Customer PDF, ZIP Bundle, or (Admin/Pricing only) Watermarked Internal Cost Sheet. Any recipient can validate a PDF's SHA-256 authenticity hash via `/api/verify/:hash` or the built-in verifier on the sign-in page.
4. **Administration**: Super Admins and Pricing Managers manage SKUs, mark-ups, freight/customs/SASO/handling %, engineering manifold/regulator/quantity rules, users, and read-only audit logs from the left navigation rail.
