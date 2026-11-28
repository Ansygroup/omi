# Payments

The agent never holds a card. For each purchase it asks the wallet for a card scoped to
the exact amount, marks it used after one charge, and enforces per-request and daily caps.
`alwaysAsk: ["purchase"]` routes approval to the owner. A failed charge returns a reason;
no partial state is reported as paid.
