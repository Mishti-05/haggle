# Haggle build scope

## Product claim

An AI buyer can negotiate using merchant-approved tradeoffs, but deterministic code prevents an unauthorized deal. A signed quote carries the agreed amount into a PayPal sandbox checkout.

## First demo

The first complete demo has one seeded small-batch product, a buyer AI with a private budget, one merchant policy, a short negotiation, one signed quote, and one PayPal sandbox approval and capture. The seeded policy caps total price concessions at 10% over five rounds and requires an agreed price of at least $45 for free shipping. Show at least one merchant counter and one blocked invalid proposal. Keep the merchant floor server-side and out of model context.

## Build priorities

1. Deterministic policy, offer validation, and signed quote lifecycle.
2. PayPal sandbox order approval and capture using only the verified quote amount.
3. AI merchant proposals with structured output; deterministic fallback when the provider is unavailable.
4. Buyer AI proposes an opening offer and private-budget-bound next steps; the buyer can edit counters, cannot send or accept above the private budget, and must approve a purchase.
5. Persist negotiation, quote, order, and private buyer-budget state locally; verify PayPal webhooks and reconcile payment states.
6. HTTP MCP tools for product discovery, offer rounds, quote acceptance, and checkout initiation.
7. A protected merchant view for order status, captured volume, observed discount, and recent negotiation turns.
8. External MCP client proof after the basic payment journey works reliably.

## Deferred

Managed database hosting, merchant self-service policy setup, many catalog items, multiple buyer personas, success-fee invoicing, prepaid credits, a large analytics dashboard, and tax calculation are follow-on work. The project does not need these to demonstrate its core claim. Merchant order and transcript data is available only through the dashboard session protected by the server-side access key.

## Success evidence

- The negotiated total equals the signed quote and PayPal order total.
- A below-floor or otherwise invalid model proposal cannot produce an accepted quote.
- An expired or consumed quote cannot start another checkout.
- The demo reports captured orders, discount from list, and usage cost without claiming causal lift.
- A new user can run the prototype from the README.
