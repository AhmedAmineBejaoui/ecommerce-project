<!-- portfolio-language-guide -->
# ecommerce-project

**English** · [Deutsch](#deutsch) · [Français](#français)

Explore the ecommerce-project source code and existing documentation. · JavaScript

<details>
<summary>Deutsch</summary>

## Deutsch

Quellcode und vorhandene Dokumentation von ecommerce-project entdecken. · JavaScript

</details>

<details>
<summary>Français</summary>

## Français

Découvrir le code source et la documentation existante de ecommerce-project. · JavaScript

</details>

---


## Local demo
Open `API/index.html` in a browser. The catalog uses a public demo API and checkout is a simulation, not a payment system. Do not enter real customer/payment data or transfer money. Catalog and cached cart values are validated; the confirmation renders text rather than interpreting user or catalog values as HTML. Duplicate cached product IDs are reduced to the first valid row. Quantities are limited to 1–999 items per product, prices are display-only, and totals must never be trusted by a real payment server. Cart mutations are not applied to the displayed state if browser storage is denied or a save fails. If another tab has changed the cart, the displayed snapshot is refreshed and the action must be retried. This is a best-effort stale-snapshot check, not an atomic multi-tab transaction.

Run the dependency-free regression tests with Node.js 24: `node --test tests/*.test.cjs`.
