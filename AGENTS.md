
- Stripe is called directly at api.stripe.com with the project's own keys (`supabase/functions/_shared/stripe.ts`), never through the Lovable connector gateway — managed payments are disconnected. Checkout is Stripe-hosted: `create-checkout` returns the session `url` and the return address is fixed server-side, never taken from the browser.
