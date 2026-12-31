# Menú y compras: handoff

Single-page meal planner for Montevideo, Uruguay. The user picks days, people and a budget in UYU; the app builds a menu from 30 recipes and a shopping list, and compares the total across five supermarket chains. All UI text is Rioplatense Spanish (voseo). Keep it that way.

`index.html` is the whole app: plain HTML, CSS and JavaScript, no build step. It opens directly in a browser.

## Goal

Turn it into a normal website that does not depend on Claude and refreshes its prices by itself:

1. A script (`scripts/precios.mjs`, Node) collects prices and writes `precios.json`.
2. A GitHub Action runs it daily and commits the file.
3. GitHub Pages serves the site. The page fetches `precios.json` on load and falls back to the prices in the code if that fails.

## Code map (inside the `<script>` in index.html)

- `I`: ingredients. `[name, section, unit, pack size, base price, source, meat type, sold by weight]`
- `ST` / `SK`: chains and their keys: `disco` (Disco and Devoto), `tata`, `ti` (Tienda Inglesa), `dorado`, `macro`
- `P`: price per chain. `[source, disco, tata, ti, dorado, macro]`, for the pack size in `I`. 0 or missing means not reported.
- `F`: source label exceptions, keyed `chain:ingredient`
- `R`: recipes. `[id, name, minutes, "ingredient:amount per person ...", "step|step|..."]`. Oil, salt and spices are added to all of them.
- `price(i, st)`: order is user's price for that chain, chain price, user's general price, median of chains
- `buy()`: rounds up to whole packs, or to 50 g for items sold by weight
- `solve()` / `score()`: local search that keeps the menu under budget, avoids repeats and respects locked dishes
- `s`: saved state, in localStorage under `menu-v1`

## Remove (Claude only)

- `window.claude?.use('sample')`: the web price search. Remove the `#web`, `#stop`, `#webmsg` and `#prop` elements and their handlers.
- `window.claude?.use('db')`: cross-device sync, with `push`, `ref`, `fresh`, `busy` and `base`. Keep the localStorage saving.
- `<meta name="claude:search">`

Both calls are guarded, so the page already works without them.

## precios.json (suggested)

```json
{
  "actualizado": "2026-12-30",
  "precios": {
    "papa": {
      "disco": { "precio": 79, "fuente": "SIPC", "fecha": "2026-11-30" }
    }
  }
}
```

Prices must be for the pack size in `I`. Show the source and date in the UI, as it does now.

## Price sources

- **SIPC (Ministerio de Economía), start here.** Monthly medians by chain:
  - https://www.precios.uy/wp-content/uploads/2026/12/cadenas_noviembre_2026.xlsx
  - Report page: https://www.precios.uy/noviembre-2026/
  - The file is published the month after the one in its name. Do not assume the URL pattern is fixed: read the link from the report page.
  - Columns are chains, rows are product + brand + size, and `--` means no data. The app uses the cheapest brand per chain.
  - El Dorado reports no meat or produce.
- **Disco and Ta-Ta online stores.** They appear to run on VTEX, which usually exposes a catalog search endpoint. NOT TESTED. Check each site's terms and robots.txt before automating, and keep requests few and slow.
- **Tienda Inglesa: SIPC only.** Its website states that collecting its prices is prohibited. Do not scrape it.

## Rules for the script

- Match products with an explicit table (ingredient to SIPC row or store product), never by loose text search.
- Convert to the pack size in `I`.
- If a source fails, or a price is less than half or more than double the previous one, keep the last good price with its old date and log it.
- Never invent or estimate a price silently.

## Known gaps

- Labelled `estimado` in the code, not from a real source: milk, muzzarella, tuna, garlic, lemon, zapallitos, breadcrumbs, yeast and spices.
- Chicken leg and thigh is calculated as 1.15 times the whole chicken price.
- A few Disco prices (onion, bell pepper, sweet potato, squash) come from an undated delivery-app listing.

## Check before finishing

- No sideways scroll at 360 px wide. Dark theme only.
- 5 dinners for 2 people with a $2.500 budget should stay under budget.
- The page still works with `precios.json` missing.
