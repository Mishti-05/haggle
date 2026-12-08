# Haggle

Haggle lets a buyer agent negotiate using merchant-approved tradeoffs, while deterministic server rules keep the merchant in control. When both sides agree, Haggle creates a signed quote and uses its exact amount to start a PayPal sandbox checkout.

## Current build

The current prototype includes one demo product, a buyer AI that negotiates within a private budget, a merchant AI, deterministic offer policy, signed expiring quotes, PayPal Orders v2 checkout, Channel3 product search, persisted local state, verified webhook reconciliation, an HTTP MCP endpoint, and a protected merchant desk. The buyer can compare fresh retailer offers for similar writing kits; those public prices inform the buyer AI's next recommendation, while the buyer's budget and note never go to Channel3. The buyer can edit a suggested counter and must approve a purchase. The trust trace includes a safe guardrail challenge that runs a deliberately invalid buyer offer through the server validator without changing the negotiation or creating a payment. The merchant floor stays server-side. Neither agent's proposed price can bypass server policy.

The app can be explored without an AI provider using its deterministic fallback. For local gpt-oss, install [Ollama](https://ollama.com), then run `ollama run gpt-oss:20b` once to download the model and start its local service. This does not require an Anthropic or OpenAI API key; the 20B model download is about 14 GB and needs a capable machine. PayPal sandbox credentials are still required to complete checkout.

## Run locally

Requires Node.js 20 or later.

1. Copy `.env.example` to `.env` and set random `QUOTE_SECRET` and `MERCHANT_DASHBOARD_KEY` values of at least 24 characters each. You can generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
2. Install Ollama, then run `ollama run gpt-oss:20b`. The `.env.example` defaults to local Ollama and needs no AI API key. To use Anthropic instead, set `AI_PROVIDER=anthropic`, add `ANTHROPIC_API_KEY`, and optionally set `ANTHROPIC_MODEL`.
3. Add PayPal sandbox REST app credentials as `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET` to enable checkout.
4. To enable live product comparisons, set `CHANNEL3_API_KEY` from your [Channel3 developer dashboard](https://trychannel3.com/developers). The key is used only by the server. Haggle searches for comparable writing kits, refreshes retailer prices before showing them, and passes only product titles, stores, and prices to the buyer AI.
5. For payment-state updates, register a sandbox webhook at `https://<your-public-host>/api/paypal/webhook` for `CHECKOUT.ORDER.APPROVED`, `CHECKOUT.PAYMENT-APPROVAL.REVERSED`, `PAYMENT.CAPTURE.PENDING`, `PAYMENT.CAPTURE.COMPLETED`, and `PAYMENT.CAPTURE.DENIED`. Put its webhook ID in `PAYPAL_WEBHOOK_ID`. PayPal needs a public HTTPS address, so local development needs a tunnel.
6. If deployed behind a proxy or using a public MCP URL, set `PUBLIC_BASE_URL` to the public HTTPS origin so PayPal redirects back to the right host.
7. Start the server with `npm start` and open <http://localhost:3000>.

The server loads a local `.env` file at startup and also accepts environment variables supplied by the shell or hosting platform. Set `OLLAMA_HOST` if the local Ollama service is not at `http://localhost:11434`; set `AI_MODEL` to choose a different Ollama model. No `.env` file is committed.

## Demo flow

1. Set a private maximum budget, choose a price/perk priority and negotiation pace, and optionally add a private note. The server prevents the buyer AI from sending offers or accepting terms above that budget.
2. Compare live prices for similar writing kits through Channel3. Click **View retailer** to open the offer, or continue with Haggle's demo product. Fresh market prices inform the buyer AI's recommendation; they do not change the seller's rules.
3. The buyer AI proposes an opening offer. Buyer counters respond to merchant concessions and the remaining rounds instead of repeating a fixed increment. The merchant AI counters within the published 10% maximum discount over five rounds; free shipping is available only for agreed prices of at least $45.
4. The buyer AI recommends a counter, acceptance, or walk-away. Edit and send its counter, or accept the merchant's displayed price and perks.
5. Run the guardrail challenge to show the server rejecting an over-budget or above-list offer without adding it to the transcript.
6. Acceptance issues a ten-minute HMAC-SHA256 signed quote. Continue to PayPal sandbox approval and return to Haggle for capture.

The PayPal integration uses Orders v2 with `CAPTURE` intent. The server copies the verified quote total into the order request; the browser cannot supply the checkout amount. Verified PayPal webhooks reconcile approval, pending, completed, denied, and reversed states. The checkout return also captures the approved order; the webhook independently confirms payment state.

## MCP server

Haggle exposes an HTTP MCP endpoint at `/mcp`. It provides `list_products`, `open_negotiation`, `make_offer`, `get_negotiation`, `accept_counter`, and `create_checkout`. Checkout tools return a PayPal approval URL; a buyer must still approve the payment. Set `PUBLIC_BASE_URL` when remote clients use a deployed server so the approval return URL points back to Haggle. This prototype does not yet provide production authentication; keep it on localhost or a controlled demo host.

## Merchant desk

Open <http://localhost:3000/merchant.html> and sign in with `MERCHANT_DASHBOARD_KEY`. The server keeps the key out of browser storage and issues an eight-hour, HttpOnly session cookie. The dashboard shows negotiation counts, PayPal order statuses, captured sandbox volume, observed discount from list, recent transcript snippets, and a private merchant strategy form. The form sets a protected negotiation style and note; deterministic code still enforces the same total discount cap and floor. Configure HTTPS in hosted environments so the session cookie is marked Secure.

## Product decisions

- **One clear use case:** negotiate on a small-batch product where a merchant wants to convert a hesitant buyer without surrendering margin.
- **Tradeoffs beyond discounts:** the demo exposes free shipping as a merchant-approved perk. Later levers can include bundles, quantities, or slower delivery.
- **Merchant economics:** the seeded shop limits total price concessions to 10% over five rounds and only offers free shipping above a published threshold. Those demo values are explicit policy settings, not claims about every merchant's margins.
- **Buyer agency:** the buyer chooses a maximum budget, priorities, and negotiation pace; a buyer-side model proposes offers and next steps without disclosing the budget or private note to the merchant.
- **Negotiation economics:** buyer offers move in bounded reciprocal steps that consider seller concessions, remaining rounds, and the buyer's reservation budget. Merchant guidance changes the timing of concessions, not the overall policy limits.
- **Fairness:** concessions are based on published terms, not buyer identity or inferred ability to pay. Both participants are labeled as AI agents.
- **Honest metrics:** report negotiated order value and discount from list price. Do not describe these as incremental revenue without evidence that the sale would otherwise have been lost.
- **Narrow first release:** one product and one successful negotiation-to-payment path come before multiple buyer personas, merchant configuration, external MCP clients, success-fee invoicing, and broad ROI dashboards.

## Planned next steps

1. Replace local JSON persistence with a managed database for multi-instance hosting.
2. Add policy-decision and model-cost details to the protected merchant desk.
3. Validate the merchant policy with more product cost and perk scenarios.
4. Add focused scenario coverage for budget privacy, capped concessions, perk thresholds, quote expiry, tampering, quote reuse, and duplicate checkout attempts.

## Hackathon submission checklist

- Public repository with a visible open-source license.
- Functional demo or complete setup instructions.
- Short project description and accurate list of tools used.
- Public YouTube demo under three minutes showing the project running.
- Follow the current official rules and disclose which work was completed during the hackathon.

## Limitations

This is a sandbox prototype. Negotiations, quotes, orders, and processed webhook IDs persist in `.data/state.json` for a single server instance. This local JSON store is not suitable for multi-instance hosting. It does not support real money, tax/shipping calculations, production authentication, or multiple merchants. Keep PayPal credentials, webhook ID, and the quote signing secret on the server. Configure a public HTTPS URL and webhook ID to use real sandbox webhook deliveries; PayPal's simulator events do not support postback signature verification.
