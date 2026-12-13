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

Expenses per sq ft, unit, site or room outside a plausible range for the property type are set to missing; the row and its ratio are kept. See decision 0012.

### What the first hand check and review caught

The first build of version 2026-12 failed the hand check. Two faults were found and fixed before the version was published.

1. **Note rate scale.** Filers write the same rate three ways: 3.456 (percent), 0.03456 (decimal) and 0.0003456 (decimal divided by 100). The pipeline scaled only the first two. The third read as 0.03456%, which made implied whole-loan amounts 100 times too large. 599 of 122,717 stored loan rows were rescaled and 15 set to missing (rates of zero or outside 0.5% to 25%). See decision 0011.
2. **Pari passu matching.** Each trust holding a note in a portfolio loan can list a different first property, so matching on the first property's ZIP code missed them. The same loan was counted once per trust. Loans now also match on origination date, note rate and underwritten NCF to the dollar. Unique loans fell from 19,368 to 16,059. See decision 0011.

A code review then found that matching on trust and asset number alone chained unrelated loans together, because some trusts reuse an asset number for a different loan in a later filing. That key now also needs the same note rate. Both checks above were re-run after this fix with the same results.

A third rule came from the same review: an implied whole-loan amount below 98% of the notes the trusts hold is treated as a bad input, and the note sum is used. See decision 0009.

After the fixes, the all-types series shows the pandemic gap (25 loans in the window ending June 2020), the rise in rates through 2022 to a peak of 7.40% in the window ending October 2023, and no negative spreads.

## Design

### Type

Body text and headings use Source Serif 4. Labels, tables, chart axes and source lines use IBM Plex Sans. Both are self-hosted WOFF2 files under `site/vendor/fonts/`, licensed under the SIL Open Font License 1.1. No font host is used. Numbers use tabular figures so columns line up.

### Colors

The site has six color tokens: paper, ink, muted ink, rule, accent and compare. A seventh, faint ink, is used only for de-emphasized chart marks. Accent marks the subject series. Compare marks a reader's own numbers or a second series.

Contrast was computed with the WCAG 2.1 relative luminance formula. The target is 4.5:1 for text and 3:1 for chart marks.

Light mode, paper #F6F1E7:

| Token | Value | Contrast on paper | Use |
|---|---|---|---|
| ink | #1B1A17 | 15.46:1 | Text, rules |
| muted | #5E5A52 | 6.10:1 | Deks, source lines, axes |
| accent | #9C2F1F | 6.57:1 | Subject series, labels |
| compare | #2F5D7C | 6.26:1 | Second series |
| faint | #8A8478 | 3.30:1 | De-emphasized chart marks only |
| rule | #D9D1C2 | 1.35:1 | Hairlines and grid lines only |

Dark mode, paper #16150F:

| Token | Value | Contrast on paper | Use |
|---|---|---|---|
| ink | #ECE6D8 | 14.70:1 | Text, rules |
| muted | #A8A193 | 7.13:1 | Deks, source lines, axes |
| accent | #E07A62 | 6.21:1 | Subject series, labels |
| compare | #86AECB | 7.78:1 | Second series |
| faint | #7A7468 | 3.94:1 | De-emphasized chart marks only |
| rule | #3A372E | 1.54:1 | Hairlines and grid lines only |

All text colors pass AA. Accent, compare and faint pass 3:1 for chart marks. Faint is never used for text. Rule is decoration, so it has no contrast target.

### Color vision

Accent and compare have close to the same lightness, so they are told apart by hue: red against blue. That pair holds up under the three common color vision differences. The check simulated each one with the Machado (2009) matrices and measured the CIELAB difference between the two colors. A difference above about 20 is easy to see.

| Pair | Mode | Normal | Protan | Deutan | Tritan |
|---|---|---|---|---|---|
| Accent and compare | Light | 76 | 48 | 63 | 91 |
| Accent and compare | Dark | 67 | 43 | 55 | 81 |
| Accent and faint | Light | 56 | 32 | 35 | 64 |
| Accent and faint | Dark | 46 | 18 | 31 | 55 |

Accent and faint in dark mode under protan is the weakest case at 18. Charts draw faint marks thinner than accent marks, so the two also differ in weight.

### Print

The print stylesheet sets letter paper with 0.6 inch margins. It hides the navigation and all controls. It keeps every exhibit's source line and the byline, and it prints the byline's web address. It forces the light colors on white paper, even when the screen is in dark mode, so print contrast is at least as high as the light mode figures above.
