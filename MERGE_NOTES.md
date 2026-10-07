# Academic-History-&-Finances integration

Origin was fetched successfully on 2026-10-07. The working tree was clean before
work. Reconciled branches in dependency order: academic (app/bootstrap), wallet,
then scheduling preferences. Each reported `Already up to date` because the
existing integration history already contains all three tips. No manual merge
conflicts occurred, and no branches were pushed or merged into main.

Source tips: academic `c0b6010`, wallet `f48a13b`, scheduling `7218dad`.

## Completed wiring

- Mounted the preferences router at `/api/preferences` using the same database
  readiness and production fake-authentication restrictions as wallet.
- Connected `/scheduling-preferences` and navigation from academic home and wallet.
- Aligned preferences requests with the existing Vite `/api` proxy, while keeping
  the `VITE_API_URL` override, and encoded student IDs in request paths.
- Installed the existing Axios dependency without changing dependency manifests.

## Checks

Academic: 23 backend tests passed. Wallet: 2 integration tests passed.
Final combined validation: 28 backend tests, 6 frontend tests, lint and production
build passed. HTTP tests use the actual wallet/preferences frontend helpers and
Express routes with mocked persistence; preference saves run real Mongoose schema
validation. Checks include authorization, date restrictions, field whitelisting,
invalid days/time ranges and missing database configuration.

## Remaining issues

- Live MongoDB persistence and interactive browser flows are unverified.
- Academic endpoints need shared verified authentication, models and the approved
  removal adapter through `server/config/academicIntegration.js`; without that
  module they return 503. See `server/ACADEMIC_HISTORY.md`.
- Wallet/preferences retain fixed development student headers and require real
  authentication before production. The staff preference component remains
  available for a future staff workflow; its API helper currently uses the fixed
  student identity, so verified staff authentication must be integrated first.
- Scheduling's deadline remains the branch placeholder `2026-12-31T23:59:59Z`.
