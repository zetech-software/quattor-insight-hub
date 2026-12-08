
- Stripe is called directly at api.stripe.com with the project's own keys (`supabase/functions/_shared/stripe.ts`), never through the Lovable connector gateway — managed payments are disconnected. Checkout is Stripe-hosted: `create-checkout` returns the session `url` and the return address is fixed server-side, never taken from the browser.

- One-time payments (Checkout `mode=payment`) are written only to `public.one_time_access` (one row per Checkout session, upsert ignoring duplicates); `provisionClient` must never write `subscriptions` for them. Why: `subscriptions` holds one row per user, so a one-time purchase would overwrite the active recurring contract.

- Subscription plan identity is the pair `(code, environment)`, enforced by a database unique constraint; every single-plan lookup must filter both before maybeSingle. Why: test and live catalogs coexist with the same plan codes.

- Direct subscription-plan reads are limited to staff or the customer's own subscription matched by code and environment; commercial offers use `public-plans`. Why: inactive catalogs and provider identifiers must not be exposed to unrelated customers.

- Public catalog requests explicitly select production for production builds and test otherwise; the endpoint also maps live/sandbox to production/test. Why: a missing environment must not route the published checkout to sandbox.
