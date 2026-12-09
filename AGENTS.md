
- Stripe is called directly at api.stripe.com with the project's own keys (`supabase/functions/_shared/stripe.ts`), never through the Lovable connector gateway — managed payments are disconnected. Checkout is Stripe-hosted: `create-checkout` returns the session `url` and the return address is fixed server-side, never taken from the browser.

- One-time payments (Checkout `mode=payment`) are written only to `public.one_time_access` (one row per Checkout session, upsert ignoring duplicates); `provisionClient` must never write `subscriptions` for them. Why: `subscriptions` holds one row per user, so a one-time purchase would overwrite the active recurring contract.

- Subscription plan identity is the pair `(code, environment)`, enforced by a database unique constraint; every single-plan lookup must filter both before maybeSingle. Why: test and live catalogs coexist with the same plan codes.

- Direct subscription-plan reads are limited to staff or the customer's own subscription matched by code and environment; commercial offers use `public-plans`. Why: inactive catalogs and provider identifiers must not be exposed to unrelated customers.

- Public catalog requests explicitly select production for production builds and test otherwise; the endpoint also maps live/sandbox to production/test. Why: a missing environment must not route the published checkout to sandbox.

- Paid content access is decided only in the database: `public.has_paid_plan_access(plan_code)` (active subscription, or unexpired `one_time_access`; one-time plans never unlock through `subscriptions`) gates both `content_items` rows and files in the private `paid-content` bucket, matched by `content_items.storage_path`. The browser opens files with short-lived signed URLs and never filters entitlement itself. Why: links and files must not reach customers who have not paid.

- Content writes (rows and bucket files) require `has_admin_area_access` (admin, manager); support is read-only. `/conteudos` is client-only, staff use `/admin/conteudos`.

- Diesel tier switch is enforced in `provisionClient`: a new Stripe subscription for a `diesel_*` plan cancels the customer's previous `diesel_*` Stripe subscription (callback from `payments-webhook`) before the row is overwritten, and fails closed if the cancel fails. Why: a customer may hold at most one Diesel subscription and must never be billed for two tiers.

- Customer cancellation goes through `cancel-subscription`, which only sets `cancel_at_period_end` at Stripe for the caller's own row and never changes `status`; `status` becomes `cancelled` only from Stripe's `customer.subscription.deleted`. Why: access must last until the end of the paid period.

- Subscription period, renewal and cancel state come from Stripe (`subscriptionFields` in `payments-webhook`), read at checkout completion and on every `customer.subscription.*` event; never computed locally. Why: renewal is automatic at Stripe and the row must mirror it.

- Migration-owned history and dashboard RPC types extend the generated schema in `src/lib/databaseClient.ts`, reusing the existing authenticated client. Why: regenerated Cloud types can omit these RPCs; never edit generated files to compensate.

