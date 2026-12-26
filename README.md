# Loan Approval Request (LAR)

A configurable Loan Approval Request platform for commercial banks, migrated from
Power Apps / SharePoint / Power Automate to React, Node/Express, Prisma and PostgreSQL.

Every bank-specific element — name, logo, colours, wording, currency, and the contents of
every dropdown — is stored as data, so the same build is deployed for each client.

## Modules

| Module | Purpose |
|---|---|
| **Dashboard** | Searchable, paged list of requests with status |
| **LAR Section 1** | Relationship, borrowers, guarantors, repeatable loans, collateral, exceptions, approvals |
| **AMP (Section 2)** | Annual review dates, facilities, financial reporting schedule, covenants |
| **RES (Section 3)** | Relationship and borrower exposure, interest/non-interest bearing deposits |
| **IAF (Section 4)** | Interim Action Form — originally approved vs proposed terms |
| **Loan Code Worksheet** | Per-loan coding output for Loan Operations, with environmental due diligence logic |
| **Settings** | Branding, theme and the dropdown master |
| **Users** | User and role administration |

## Running it

```bash
cp .env.example .env     # adjust DB_PORT if 5432 is taken

# JWT_SECRET has no default — the server refuses to start without one
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
# paste the result into JWT_SECRET in .env, then:

docker compose up -d --build
```

- Client: http://localhost:3000
- API: http://localhost:4000/api
- Health: http://localhost:4000/api/health

On first start the server syncs the schema and seeds roles, reference lists and
one admin account. Sign in with the username in `SEED_ADMIN_USERNAME` (`admin`)
and the password in `SEED_ADMIN_PASSWORD`. Leave that unset and a built-in
default is used, which the server warns about on every boot.

### Running without Docker

```bash
cd server && npm install && npx prisma generate
npx prisma db push && npm run seed && npm run dev

cd client && npm install && npm run dev
```

## Authentication and user accounts

Sign-in is **username and password**, verified against a bcrypt hash and
exchanged for a JWT. Email is a contact field only, and is optional.

**Accounts are created by an administrator — there is no sign-up route.**
`POST /api/users` and the Users screen both require the Admin role; the staff
directory (`GET /api/users`) is Admin-only too. The client hides those screens
from non-admins, but the server enforces it independently, so a non-admin
reaching the URL directly gets a 403.

### How passwords are handled

- Hashed with **bcrypt at cost 12** (`BCRYPT_ROUNDS`). Plain text is never
  stored, logged or returned — no endpoint selects `password_hash`.
- Validated by one module, [`server/src/utils/credentials.js`](server/src/utils/credentials.js),
  used by account creation, admin password reset, self-service change and the
  seed, so the rules cannot drift apart between them.
- Default policy: 12+ characters with upper, lower, digit and symbol; not a
  common password; not containing the user's name or username. Every rule is
  configurable per bank through the `PASSWORD_*` environment variables.
- Passwords over 72 bytes are **rejected rather than accepted**, because bcrypt
  silently ignores anything past that point.
- The Users screen shows a live checklist as the admin types, but it is a
  convenience: the server re-validates everything it receives.

### Other protections

| Concern | What the code does |
|---|---|
| Weak signing key | Server exits at boot unless `JWT_SECRET` is 32+ characters |
| Brute force | 5 failures per account and 50 per IP in 15 minutes (configurable). The IP limit is deliberately loose — a branch office shares one address |
| Username enumeration | Unknown username and wrong password return the same message, and a dummy bcrypt comparison keeps the timing equal |
| Revoked access | Every request re-reads the user from the database, so deactivating someone or changing their role takes effect immediately, not at token expiry |
| Lockout of all admins | The last active admin cannot be deactivated or moved off the Admin role, and nobody can deactivate themselves |

The login throttle is **in-process memory**: it resets on restart and is not
shared between instances. Running more than one API container means moving it
to Redis or the load balancer.

## Demo data

`prisma/seed.js` installs only what a real bank needs on a blank install: roles,
reference lists, branding and one admin. For a walkthrough with something in it,
there is a separate script:

```bash
docker compose exec server node prisma/seed-demo.js           # create
docker compose exec server node prisma/seed-demo.js --reset   # replace what it made before
```

It adds seven fictional users — one per role, so the approval buttons can be
seen from each side — and five requests, one at each point in the workflow
(Draft, Submitted, Pending SCO, Pending Final, Approved), with borrowers,
guarantors, loans, collateral, credit exceptions, signatures, AMP reporting
schedules and covenants, a full RES, and one interim approval form.

It prints a generated password for the demo accounts and does not store it
anywhere; set `DEMO_PASSWORD` to choose your own. Re-running without `--reset`
does nothing, so it cannot duplicate itself.

Everything it writes is owned by the demo accounts, and `--reset` only deletes
requests those accounts created — the admin's own records are never touched.
**Do not run it against a live bank's database.**

## Configuring the product for a bank

Everything below is changed through the UI or the API — no code edits, no rebuild.

### Branding and theme

**Settings → Branding & Theme.** Bank name, application title and subtitle, logo URL,
currency symbol and code, TCE threshold, font, the description banner, and eight theme
colours. Colours are written to CSS custom properties at runtime, so a saved change
re-skins every screen immediately.

Values live in the `tenant_config` table, so a new client is a row set rather than a branch.

### Dropdown values

**Settings → Dropdown Master.** Every dropdown in the application reads from the
`dropdown_lists` table. Add, rename, reorder, disable or delete values, or create an
entirely new list. Seeded lists include relationship status, entity type, OFAC alert,
guarantee type, loan type, risk rating, collateral type, valuation type, exception
names and actions, LOB branches, AMP reporting types, frequencies and covenant types.

In the UI a field opts in by naming a list rather than hard-coding options:

```jsx
<SelectField label="Loan Type" listName="LoanType" value={...} onChange={...} />
```

Repeatable tables do the same through a column spec, so adding a column to a
repeatable section is a data change rather than new JSX.

## Business rules implemented

- **Net Loan Amount** = Total Loan Amount − Less Participation (recalculated as you type and on save).
- **Collateral net margined value/cost** = (value or cost × advance rate) − prior liens, with column totals.
- **AMP Next Annual Review** defaults to Last Annual Review + 12 months.
- **RES borrower exposure** is derived by summing each borrower's GBC Commit.
- **RES deposit totals** sum the average balances in each section.
- **RES cross-tab mapping** pulls relationship status, TCE code and officer from Section 1, and
  matches interest rate and net loan amount to the corresponding loan number.
- **IAF** uses *Sponsor* as the field name when the LAR has multiple borrowers and
  *Borrower* when it has one; original LAR and approval dates come from the workflow record.
- **Loan Code Worksheet** generates one worksheet per loan from Section 1, AMP and RES.
- **Environmental due diligence** applies the seven-rule decision table, with SBA loans and
  exemptions short-circuiting ahead of it (`server/src/services/environmentalLogic.js`).
- **Conditional fields**: participant banks appear only for participations, interest reserve
  amount only when a reserve applies, NOI source and cap rate only for CRE loans.

## Approval workflow

Original LAR approvals are sequential:

```
Draft → Submitted → Pending SCO → Pending Final → Approved
         (RM)        (SCO)         (DER or CRO/CCO)
```

DER and CRO/CCO are alternatives at the final stage, not simultaneous approvers.
Subsequent IAFs skip RM approval. Any approver may return a request to the underwriter
or an earlier stage, with comments required. Every transition is written to `approval_log`,
and the next approvers are notified in-app. Approved requests become read-only.

## Layout

```
server/
  prisma/schema.prisma     # all models; the single source of truth for the schema
  prisma/seed.js           # roles, reference lists, tenant defaults, admin user
  src/routes/              # auth, users, config, dropdowns, lar, amp, res, iaf, lcw, workflow, attachments
  src/services/            # approval workflow, environmental due diligence
  src/utils/mappers.js     # Prisma camelCase <-> API snake_case, in one place
  src/utils/coerce.js      # turns blank form strings into nulls/numbers
client/
  src/context/             # ConfigContext (theme), AuthContext, DropdownContext
  src/components/common/   # Field, RepeatableTable, Section, AttachmentPanel
  src/pages/               # one page per module
  src/utils/pdf.js         # lazy-loaded PDF export
```

## Notes for the next developer

- **Schema changes**: edit `prisma/schema.prisma`, then `npx prisma migrate dev --name <change>`.
  The entrypoint applies committed migrations with `migrate deploy`; with no migrations present
  it falls back to `db push`, which is what a fresh development stack gets.
- **Attachments** are stored on a Docker volume and served only through an authenticated
  download route that resolves paths against the upload directory. For multi-instance
  deployment, move them to object storage.
- **Electronic signatures**: the approval grid captures typed names and dates. The original
  specification calls for DocuSign; that integration is not built.
- **Collateral margin formula** is implemented as advance rate less prior liens. The source
  requirements marked this as needing confirmation from the bank — verify before go-live.
- **Notifications** are written to the `notifications` table and exposed at
  `/api/workflow/notifications`. Email delivery is not wired up.
- **Auth hardening still outstanding** before production: no multi-factor
  authentication, no password expiry or history (a user may reuse an old
  password, though not the current one), no account-recovery flow — an admin
  resets a forgotten password — and the JWT cannot be revoked before it
  expires, so a stolen token stays valid for up to `JWT_EXPIRES_IN`.
  Deactivating the user does block it, since authorisation is re-read per
  request. The weak-password list is a short built-in one; check against a real
  breach corpus (such as the Have I Been Pwned range API) instead.
