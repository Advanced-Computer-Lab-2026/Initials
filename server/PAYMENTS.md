# Extra-hours settlement (91–94)

Student page: `/payments`. API prefix: `/api/extra-hours/payments`.

## Demo data

From `server`, run `npm run seed:payments`, then refresh `/payments`. This creates three demo approvals (500, 750, 1250 EGP) per advising student using existing courses matching their major, plus an outstanding installment due in 45 days. Missing wallets receive a 3000 EGP demo opening credit; existing balances and history remain untouched. Reruns preserve approvals and settlements; installments are created once per calendar month. Requires existing advising students, an active coordinator/admin, a term, and three courses per major. Disabled in production.

Use one approval for wallet payment, another for deferral, and another for sandbox checkout/cancellation/retry. Receipts appear after settlement. Gateway tests still require Stripe test credentials. These fixtures simulate upstream approvals; they are not real academic approvals. Completing payment/deferral activates their course registrations.

## Required upstream records

This branch does not implement approval requirements 88–90 or university installment administration. The upstream workflow must write `ExtraHoursApproval` with student, term, approving user, approval date, approved course IDs, hours, positive integer `amountMinor`, and EGP currency. Students have no API to create or edit these records. Approved prices/course sets must be frozen once a charge is created. Revocation must not race an active checkout.

Finance must supply `UniversityInstallment` records with student, label, due date and outstanding status. Deferral selects the earliest future outstanding installment. No arbitrary fallback installment or invented approval is created.

On settlement, the approval's hours/course entitlement becomes active (`activatedAt`) and its courses are inserted into current `Registration` records in the same transaction. The future advising draft scheduler must consume `activeEntitlements(student, term)` from the settlement service. This does not assign timetable slots or mark a schedule processed; those workflows and capacity validation are separate dependencies.

## Sandbox configuration

Set these in the local server environment; never commit actual secrets:

```
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
PAYMENTS_RETURN_ORIGIN=http://localhost:3000
```

`STRIPE_SECRET_KEY` also accepts `rk_test_` and the user-provided `rkcs_test_` prefix. Prefix acceptance only enables API requests; Stripe must authenticate the key and authorize Checkout operations. The `rkcs_test_` prefix has not been verified in public documentation. Grant the restricted key permission to create, retrieve, and expire Checkout Sessions and any resources required by the inline price/product configuration. Live keys and publishable keys are not accepted, and checkout responses must report `livemode: false`. The webhook signing secret remains a separate `whsec_` value.

Only Stripe test keys and non-live events are accepted. Configure webhook delivery to `/api/payments/gateway/webhook` for checkout.session.completed, checkout.session.expired, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed. The raw-body webhook is mounted before express.json. Signatures expire after five minutes; final status is independently retrieved from Stripe. A redirect never marks a charge paid.

MongoDB must support multi-document transactions (Atlas/replica set). Create the model indexes before accepting payments: unique charge per approval, unique deferred entry per charge and unique gateway session reference. Existing Wallet balances are major EGP units; charges and gateway amounts use integer minor units.

Wallet debit/history, settlement, approval activation and course registrations commit together. Deferral creates an outstanding deferred charge without debiting the wallet. A pending gateway checkout blocks wallet/deferral; cancel expires it at Stripe before unlocking. Network errors retain the attempt and its idempotency key for safe resumption. Declined cards may be retried inside Checkout; cancelled/expired sessions can be replaced using Retry.

Receipts are authorized JSON rendered locally to PDF with jsPDF, like schedule downloads. Deferred confirmations are explicitly NOT PAID.

Validation: automated signature/amount/authorization tests; full live sandbox and database concurrency validation require configured test credentials and an isolated Mongo replica set. Demo records are written only by explicitly running the demo seed.
