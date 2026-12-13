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
- A DSCR above 20 is no longer always divided by 100. The note sum decides whether it is a multiple or a percentage, and in version 2026-12 all such values are real multiples, mostly co-op loans. Read as percentages, three co-op loans had shown LTVs of 84% to 100%. 161 windows changed. In the "other" group, which is never shown by itself, February 2018 went to 36.5% LTV (was 76.6%) and January 2018 to 48.4% (was 77.7%). All types moved 0.8 point of LTV or less. Some multifamily and mixed-use windows moved in median DSCR only, at most 1.73x to 2.04x (multifamily, May 2017). A DSCR above 20 is divided by 100 only when, read as a multiple, it implies under 5% of the note sum. A new sanity rule stops the build if any implied whole loan is more than 75 times its note sum (decisions 0009 and 0013).
- Expense counts on the actual basis now count properties, not statements. Each actual row carries a property number, and the page keeps each property's latest statement in the window. 23,238 actual rows come from 12,272 properties (decision 0014).
- An expense row's state is now empty when it is outside the 50 states and DC. Those rows count nationwide only, as before.
