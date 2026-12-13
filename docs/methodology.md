# Methodology

Task 13 writes the full methodology. This file starts with the checks run on the first data version.

## Checks

### Version 2026-12, loan window note rate (2026-12-13)

Cell: industrial, trailing three-month window ending June 2020. The published window has two loans.

| Trust CIK | Accession | Asset | Raw XML rate | Cleaned rate | Original amount | Implied whole amount |
|---|---|---|---|---|---|---|
| 1816147 | 0001539497-20-000966 | 31 | 0.04040000 | 4.04% | $6,630,000 | $6,625,621 |
| 1818654 | 0001539497-20-001047 | 22 | 0.04657700 | 4.6577% | $8,250,000 | $8,258,852 |

The raw rates were read straight from each filing's `exh_102.xml` with a throwaway script, not through the pipeline's parser.

Weighted by implied whole amount: (4.04 x 6,625,621 + 4.6577 x 8,258,852) / 14,884,473 = 4.3827%.

Published `rate_w`: 4.382739. Match.

The implied amounts sit within 0.1% of the original loan amounts, as they should for loans with no pari passu notes elsewhere.

### Version 2026-12, expense cell median (2026-12-13)

Cell: office, Texas, actual statements (basis A), fiscal year ending 2023.

A throwaway script rebuilt the cell from the stored property statements: one record per property and year-end, a statement period of 350 to 380 days, revenue above zero, and an expense ratio from 0.05 to 1.00.

- Rows: 18 by hand, 18 in `expenses.json`.
- Median expense ratio: 0.457063 by hand, 0.45705 from the published rows.

The difference is in the fifth decimal. `expenses.json` stores each ratio rounded to four places. The page shows the ratio to one decimal of a percent (45.7%), so the two match to the displayed precision.

### What the first hand check and review caught

The first build of version 2026-12 failed the hand check. Two faults were found and fixed before the version was published.

1. **Note rate scale.** Filers write the same rate three ways: 3.456 (percent), 0.03456 (decimal) and 0.0003456 (decimal divided by 100). The pipeline scaled only the first two. The third read as 0.03456%, which made implied whole-loan amounts 100 times too large. 599 of 122,717 stored loan rows were rescaled and 15 set to missing (rates of zero or outside 0.5% to 25%). See decision 0011.
2. **Pari passu matching.** Each trust holding a note in a portfolio loan can list a different first property, so matching on the first property's ZIP code missed them. The same loan was counted once per trust. Loans now also match on origination date, note rate and underwritten NCF to the dollar. Unique loans fell from 19,368 to 16,059. See decision 0011.

A code review then found that matching on trust and asset number alone chained unrelated loans together, because some trusts reuse an asset number for a different loan in a later filing. That key now also needs the same note rate. Both checks above were re-run after this fix with the same results.

A third rule came from the same review: an implied whole-loan amount below 98% of the notes the trusts hold is treated as a bad input, and the note sum is used. See decision 0009.

After the fixes, the all-types series shows the pandemic gap (25 loans in the window ending June 2020), the rise in rates through 2022 to a peak of 7.40% in the window ending October 2023, and no negative spreads.
