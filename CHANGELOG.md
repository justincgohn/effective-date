# Changelog

Dated entries for each release and each data refresh.

## 2026-12-12

- Repo scaffold, decision records and Pages publishing.

## 2026-12-13

- First data version, 2026-12. Rates through December 10, 2026. SEC loan filings through December 8, 2026: 389 CMBS trusts, 2,558 sampled filings, 16,059 unique loans, 41,373 expense rows.
- Note rates written as a decimal divided by 100 are now scaled, and rates outside 0.5% to 25% are dropped (decision 0011).
- Pari passu loans also match on origination date, note rate and underwritten NCF. Matching on trust and asset number now also needs the same note rate (decision 0011).
- An implied whole-loan amount below 98% of the note sum falls back to the note sum (decision 0009).
- Hand checks of one loan window and one expense cell recorded in `docs/methodology.md`.
