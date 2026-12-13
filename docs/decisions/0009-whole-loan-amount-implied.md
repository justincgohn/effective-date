# 0009. Whole-loan amount implied from DSCR

Date: 2026-12-12

## Context

A loan split into notes across trusts appears in each trust's filing with only that trust's note amount. LTV and debt yield need the whole-loan amount. No single filing gives it.

## Decision

Imply the amount from underwritten net cash flow (NCF), debt service coverage ratio (DSCR), note rate and amortization.

- Interest-only loans: `amount = NCF / (DSCR x rate)`.
- Amortizing loans: `amount = NCF / (DSCR x 12 x factor)`, where `factor = r / (1 - (1 + r)^-n)`, `r` is the note rate divided by 12, and `n` is the amortization in months.
- Fallback when an input is missing: the sum of the note amounts in the pari passu group.

- Floor (added 2026-12-13): when the implied amount is below 98% of the note sum, use the note sum. A whole loan cannot be smaller than the notes the trusts hold, so a lower figure means a stale NCF or DSCR. When the note sum is missing or zero, the implied amount stands.
- Ceiling (added 2026-12-13): when the implied amount is above the appraised value, use the note sum. A whole loan larger than the property's value means a bad NCF or DSCR. When there is no value or no note sum, the implied amount stands. See decision 0013.

The floor only works when each note is counted once. A deal filed under two CIKs doubled the note sum, and the floor then threw out correct implied amounts. Decision 0013 fixes that.

Each loan carries a flag, `ltv_basis`, set to `implied` or `notes`.

## Consequences

- LTV and debt yield cover whole loans, not single notes.
- Implied amounts inherit any error in the reported DSCR.
- The flag lets a reader or a test separate the two bases.
