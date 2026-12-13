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
- DSCR scale (added 2026-12-13): the schema calls the DSCR a percentage, and the first build divided any value above 20 by 100 on the guess that 185 meant 1.85x. In version 2026-12 no filer does that. All 66 loans with a DSCR above 20 report a real multiple, 58 of them co-op loans at up to about 85x (the largest is 83.8x). Divided by 100, those values implied a whole loan about 100 times the note sum. Most of those amounts were above the appraised value and fell to the note sum, but three co-op loans landed under it and showed LTVs of 84% to 100%. That raised the "other" windows by up to 40 points (February 2018: 76.6%, now 36.5%). "Other" is published in the data file but never shown by itself; the all-types windows moved by up to 0.8 point. The rule now lets the note sum decide. Read as a multiple, a value above 20 is divided by 100 only when the amount it implies is under 5% of the note sum. Otherwise it stands as a multiple, and the 98% floor above falls back to the note sum when the amount is short. With no note sum or no implied amount, it stands as a multiple. In version 2026-12 every one of the 65 testable values stands as a multiple, at 1.00 to 1.03 times the note sum.
- Why 5%: a filer that writes 185 for 1.85x implies, read as a multiple, its true amount divided by 100. Real loans with a DSCR of 20 or less imply a median 1.01 times their note sum and 3.3 times at the 99th percentile, so a true percentage lands near 1% and almost always under 5%. A real multiple with a stale or low NCF lands anywhere under 98%. Among 14,870 testable loans with a DSCR of 20 or less, only 15 (0.1%) imply under 5% of their notes. Dividing in that slice can at most give 5 times the note sum, not 100 times. A true percentage on a loan split more than 5 times over would stay a multiple and fall to the note sum, which errs low, not high. A first version of this rule (fix round 2) divided whenever the multiple fell under 98%. A co-op with a stale NCF could then come out 1 to 98 times its note sum.
- No ceiling on the multiple of the note sum. The re-review suggested falling back to the note sum when the implied amount is more than about 10 times it. The data does not support that. Of 14,313 loans on the implied basis, 42 sit above 10 times their note sum and 2 above 20 times. The ones checked are large loans split across many trusts, with LTVs of 25% to 54% (for example a $2.5 billion hotel loan with a $40 million note in the sample). A 10x ceiling would cut those real amounts to one note.

The floor only works when each note is counted once. A deal filed under two CIKs doubled the note sum, and the floor then threw out correct implied amounts. Decision 0013 fixes that.

Each loan carries a flag, `ltv_basis`, set to `implied` or `notes`.

## Consequences

- LTV and debt yield cover whole loans, not single notes.
- Implied amounts inherit any error in the reported DSCR.
- Co-op loans read at their real DSCR imply a whole loan close to the note sum, with a net operating income far above the debt. Their debt yield is then above the 50% limit, so their LTV and debt yield are left out, as for any loan past that limit. They still count for rate, spread, term and DSCR.
- The flag lets a reader or a test separate the two bases.
