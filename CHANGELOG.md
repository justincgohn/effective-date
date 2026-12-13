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
- Version 2026-12 rebuilt in place before publication. Deals filed under two CIKs are grouped into one deal by the loans their filings share, so each note counts once in the note sum: 389 CIKs make 385 deals. An implied whole-loan amount above the appraised value falls back to the note sum. Unique loans 16,033 (was 16,059). Loans above 100% LTV 71 (was 478). 518 of 1,210 type-month windows changed; 428 shown windows moved by more than 0.05 point of LTV. All types, window ending March 2019: 55.8% LTV (was 73.1%). Decision 0013.
- Every build now runs a sanity check on the loan data and stops on a shown window above 100% LTV, more than 1% of loans above 100% LTV, or two deal keys sharing 10 or more loans (decision 0013).
- The Senior Loan Officer survey file now holds every quarter from October 2013, so streak sentences count the full run. A run that reaches the first survey reads "for at least".
- Expense counts on the actual basis now count properties, not statements. Each actual row carries a property number, and the page keeps each property's latest statement in the window. 23,238 actual rows come from 12,272 properties (decision 0014).
- An expense row's state is now empty when it is outside the 50 states and DC. Those rows count nationwide only, as before.
