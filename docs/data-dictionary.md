# Data dictionary

Every field in the files the site loads. The files sit in `site/data/v/YYYY-MM/`, one folder per data version. A version folder is written once and never edited.

One more file sits outside the version folders: `site/data/latest.json`. It is the only file a refresh edits in place.

All files are JSON, UTF-8, with keys in `snake_case`. Dates are ISO strings (`YYYY-MM-DD`). A missing value is `null`.

The code that writes each file is named under its heading. Where this file and the code differ, the code is right and this file needs a fix.

## latest.json

Written by `pipeline/ed/version.py`.

| Field | Type | Meaning |
|---|---|---|
| `version` | string, `YYYY-MM` | The newest data version. The site opens it when a link names no version. |
| `versions` | array of strings | Every version on the site, newest first. |

Caveat: a frozen manifest cannot list versions made after it. This pointer is how an old link learns that a newer version exists.

## manifest.json

Written by `pipeline/ed/version.py` and `pipeline/ed/cli.py`.

| Field | Type | Meaning and rule |
|---|---|---|
| `version` | string, `YYYY-MM` | This version's name. The month the refresh ran. |
| `generated` | string, date | The day the refresh ran. The site's default month is the month before this one. |
| `versions` | array of strings | Every version on the site when this one was written, newest first. |
| `data_through.h15` | date | Last date with a 10-year Treasury value in `rates.json`. |
| `data_through.sofr` | date | Last date with a SOFR value. |
| `data_through.target` | date | Last date with an EFFR value. The target range has no daily series, so the EFFR file's last date stands in for it. |
| `data_through.sloos` | date | Latest date across the six SLOOS series, after redating to the survey month end. |
| `data_through.chgdel` | date | Latest quarter end across the two charge-off and delinquency series. |
| `data_through.ppi` | date | Latest month end across the six PPI series. |
| `data_through.sec` | date | The filing date of the last Exhibit 102 filing read. |
| `preliminary_months` | array of two `YYYY-MM` | The last two months in `loans.json`. The site labels them Preliminary. |
| `sources.<key>.publisher` | string | The publisher, as written in the source line. |
| `sources.<key>.series` | string | The series name, as written in the source line. |
| `sources.<key>.url` | string | The publisher's page for the series. |
| `sources.<key>.citation` | string | The source line template, with `<series>` and `<Month D, YYYY>` to fill. |

Source keys: `h15`, `effr`, `target`, `sofr`, `sloos`, `chgdel`, `ppi`, `sec`. `effr` and `target` share one URL; the page lists that publication once.

Caveat: a "data through" date is the last date in the file, not the date the publisher released it.

## Series files

`rates.json`, `sloos.json`, `chgdel.json` and `ppi.json` share one shape. Written by `pipeline/ed/rates/*.py`.

| Field | Type | Meaning |
|---|---|---|
| `<series_key>.label` | string | Plain name of the series. |
| `<series_key>.unit` | string | `percent`, `net percent` or `index`. |
| `<series_key>.frequency` | string | `daily`, `monthly` or `quarterly`. |
| `<series_key>.source` | string | A key of `manifest.sources`. |
| `<series_key>.dates` | array of dates | Observation dates, ascending. |
| `<series_key>.values` | array of numbers or `null` | One value per date. |

Rules shared by every series:

- Observations before 2016-01-01 are dropped. The site's range starts in December 2016; the extra year lets 12-month changes work from the first month.
- The Fed Board files mark a no-value day with `-9999`, `ND`, `NA`, `NC` or a blank. All read as `null`.
- The site reads a value "as of" a date as the last non-null value on or before that date. Before a series' first date it shows `Not published`.

### rates.json

Unit: percent. Frequency: daily, business days.

| Key | Series | Publisher code | First date in file |
|---|---|---|---|
| `effr` | Effective federal funds rate | NY Fed EFFR `percentRate` | 2016-01-04 |
| `prime` | Bank prime loan rate | H.15 `RIFSPBLP_N.B` | 2016-01-01 |
| `sofr` | Secured Overnight Financing Rate | NY Fed SOFR `percentRate` | 2018-04-02 |
| `ust_1y` | 1-year Treasury constant maturity | H.15 `RIFLGFCY01_N.B` | 2016-01-01 |
| `ust_2y` | 2-year | H.15 `RIFLGFCY02_N.B` | 2016-01-01 |
| `ust_3y` | 3-year | H.15 `RIFLGFCY03_N.B` | 2016-01-01 |
| `ust_5y` | 5-year | H.15 `RIFLGFCY05_N.B` | 2016-01-01 |
| `ust_7y` | 7-year | H.15 `RIFLGFCY07_N.B` | 2016-01-01 |
| `ust_10y` | 10-year | H.15 `RIFLGFCY10_N.B` | 2016-01-01 |
| `ust_20y` | 20-year | H.15 `RIFLGFCY20_N.B` | 2016-01-01 |
| `ust_30y` | 30-year | H.15 `RIFLGFCY30_N.B` | 2016-01-01 |

Caveat: SOFR starts on 2018-04-02, its first publication. The site shows `Not published` for earlier dates and leaves SOFR out of the summary.

### sloos.json

Unit: net percent of banks. Frequency: quarterly.

| Key | Series | Code |
|---|---|---|
| `std_construction` | Standards, construction and land development | `SUBLPDRCSC_N.Q` |
| `std_nonres` | Standards, nonfarm nonresidential | `SUBLPDRCSN_N.Q` |
| `std_multifamily` | Standards, multifamily | `SUBLPDRCSM_N.Q` |
| `dem_construction` | Demand, construction and land development | `SUBLPDRCDC_N.Q` |
| `dem_nonres` | Demand, nonfarm nonresidential | `SUBLPDRCDN_N.Q` |
| `dem_multifamily` | Demand, multifamily | `SUBLPDRCDM_N.Q` |

Formula (the Board's): standards = share of banks reporting tighter standards less the share reporting easier. Demand = share reporting stronger demand less the share reporting weaker. A positive standards value means net tightening.

Dating rule: the Board stamps each survey with its quarter end. The pipeline moves the date to the end of the survey month, the first month of the quarter. The fourth-quarter survey stamped 2026-12-31 is stored as 2026-10-31. This keeps every date in the past and keeps a survey from being read before it was taken. Version 2026-12 runs from 2016-01-31 to 2026-10-31, 44 surveys.

Caveat: the Board releases each survey a few weeks after the survey month ends. A value dated October 31 was not public on October 31.

### chgdel.json

Unit: percent. Frequency: quarterly. Dated to the quarter end the Board publishes. All commercial banks, seasonally adjusted, commercial real estate loans.

| Key | Series | Code |
|---|---|---|
| `cre_delinquency` | Delinquency rate | `STFBQDSX%STFBAILSX_XEOP_XDO_MA.Q` |
| `cre_chargeoff` | Charge-off rate | `STFBQCSX%STFBAILSX_XDO_MA.Q` |

The `%` is part of each code. Version 2026-12 runs from 2016-03-31 to 2026-09-30.

Caveat: these are bank loans, not CMBS loans. The Board publishes each quarter about two months after it ends, and revises earlier quarters.

### ppi.json

Unit: index (the BLS base period for each series). Frequency: monthly.

| Key | Series | Code |
|---|---|---|
| `industrial` | New industrial building construction | `PCU236211236211` |
| `warehouse` | New warehouse building construction | `PCU236221236221` |
| `school` | New school building construction | `PCU236222236222` |
| `office` | New office building construction | `PCU236223236223` |
| `health_care` | New health care building construction | `PCU236224236224` |
| `inputs` | Inputs to new construction, goods | `WPUIP2310001` |

Dating rule: each month is dated to its last day. October 2026 is stored as 2026-10-31. `M13` annual averages are dropped. A BLS value of `-` reads as `null`.

Formula on the site: the 12-month change is value / value 12 months earlier, less 1. The chart rebases each index to 100 at its first value in the 24-month window.

Caveat: BLS marks recent months preliminary and revises them for up to four months.

## target.json

Written by `pipeline/ed/rates/nyfed.py`.

| Field | Type | Meaning and rule |
|---|---|---|
| `source` | string | `target`, a key of `manifest.sources`. |
| `changes` | array | One entry per change in the federal funds target range, sorted by date. |
| `changes[].date` | date | The date the new range took effect in the NY Fed EFFR file. |
| `changes[].lower` | number, percent | Lower bound. |
| `changes[].upper` | number, percent | Upper bound. When the file gives only a lower bound, upper equals lower. |

The list starts on 2008-12-16 (0.00 to 0.25), when the target became a range. Version 2026-12 holds 34 changes, the last on 2026-12-10 (4.00 to 4.25).

Rule on the site: the range on a date is the last change on or before it. The 12-month change uses the upper bound.

## loans.json

Written by `pipeline/ed/sec/loans.py` from SEC Form ABS-EE Exhibit 102 filings.

| Field | Type | Meaning |
|---|---|---|
| `months` | array of `YYYY-MM` | Every origination month from 2016-12 to the latest month with a loan. 121 months in version 2026-12. |
| `types.<slug>.<YYYY-MM>.window` | Stats | Loans originated in the three months ending on that month. |
| `types.<slug>.<YYYY-MM>.month` | Stats | Loans originated in that month alone. Published, not shown on the site. |

Slugs: `all`, `office`, `retail`, `industrial`, `multifamily`, `lodging`, `mixed-use`, `self-storage`, `manufactured-housing`, and `other`. `other` holds the schema codes HC (health care), CH, ZZ and 98. It counts in `all` and is never shown by itself.

A loan's type is the type of its largest property by securitization value.

### Stats

Every field but `n` is `null` when `n` is 0. A field is also `null` when no loan in the set reports its inputs.

| Field | Unit | Formula |
|---|---|---|
| `n` | count | Unique loans in the set. |
| `amount` | dollars | Sum of whole-loan amounts. |
| `rate_w` | percent | Note rate weighted by whole-loan amount. |
| `rate_med` | percent | Median note rate. Published, not shown. |
| `spread_w_bp` | basis points | Spread weighted by whole-loan amount. |
| `spread_med_bp` | basis points | Median spread. Published, not shown. |
| `dscr_ncf_med` | times | Median underwritten DSCR on net cash flow. |
| `ltv_w` | fraction | LTV weighted by whole-loan amount. |
| `debt_yield_med` | fraction | Median debt yield. |
| `io_share` | fraction | Full-term interest-only loans over loans with known interest-only status. |
| `amort_med_months` | months | Median original amortization term, amortizing loans only. |
| `term_med_months` | months | Median original loan term. |

A weighted figure falls back to a plain mean when no loan in the set carries a whole-loan amount.

### Per-loan inputs (not published, used for Stats)

| Input | Rule |
|---|---|
| Unique loan | Notes of one loan held by several trusts are joined into one loan. Two rows join if they share any of three keys: (1) origination date, note rate to 4 places, maturity date, first-property ZIP; (2) origination date, note rate to 4 places, first-property NCF to the dollar; (3) trust, asset number, note rate to 2 places. Keys chain: if A joins B and B joins C, all three are one loan. Decision 0011. |
| Note rate | Filers write 3.456, 0.03456 or 0.0003456 for the same rate. Zero or below is missing. Below 0.0025 is multiplied by 10,000. Below 0.25 is multiplied by 100. A result outside 0.5% to 25% is missing. |
| Whole-loan amount | Implied from underwritten NCF, DSCR, note rate and amortization. Interest-only: NCF / (DSCR x rate). Amortizing: NCF / (DSCR x 12 x factor), factor = r / (1 - (1 + r)^-n), r = rate / 12, n = amortization months. Falls back to the sum of note amounts. When the implied amount is below 98% of the note sum, or above the appraised value, the note sum is used. Decision 0009. |
| Note sum | One original note amount per trust (the earliest filing, lowest asset number), summed across trusts. |
| Spread | (note rate - Treasury yield at the loan term) x 100, rounded to 0.1 bp. The Treasury yield is a straight-line interpolation of the H.15 curve at 1, 2, 3, 5, 7, 10, 20 and 30 years, at term months / 12. Each tenor uses its latest value on or before the origination date, up to 7 calendar days back. Beyond the 1-year or 30-year end the curve is held flat. |
| DSCR | The filed underwritten NCF DSCR. Zero or below is missing. A value of 20 or less is a multiple. Above 20 the value could be a multiple (co-op loans report up to about 85x) or a percentage (185 for 1.85x), so the note sum decides. Read as a multiple, a true percentage implies about 1% of the note sum, so the value is divided by 100 only when the multiple implies under 5% of the note sum. Otherwise it stands as a multiple, and if the amount it implies is under 98% of the note sum, the note sum is used. With no note sum or no implied amount to test, it stands as a multiple (decision 0009). |
| LTV | Whole-loan amount / securitization value of the collateral. |
| Debt yield | Underwritten NOI of the collateral / whole-loan amount. |
| Outlier cap | When LTV is above 1.5 or debt yield above 0.5, both are set to missing. The loan's rate and spread stay. |
| Collateral total | For a portfolio loan, the first property row is used if it is the portfolio total; otherwise the sub-properties are summed. |
| Interest only | True when interest-only months are at or above the loan term, or amortization is 0 or below. Unknown when amortization is not reported and the interest-only months do not cover the term. Partial-term interest-only loans count as amortizing. |
| Excluded loans | A loan with full defeasance (code `F`) or a liquidation code other than `1` (partial curtailment) is left out. |

Caveat: the last two months are Preliminary. Loans originated then are still being securitized, and the counts grow in later versions.

## expenses.json

Written by `pipeline/ed/sec/expenses.py`. Columnar: each column is an array with one entry per row.

| Field | Type | Meaning |
|---|---|---|
| `years` | `[min, max]` | First and last `year` in the rows. `[2015, 2026]` in version 2026-12. |
| `rows` | count | Number of rows. 41,373 in version 2026-12 (23,238 actual, 18,135 underwritten). |
| `columns` | object of arrays | The columns below. |

| Column | Type | Meaning and rule |
|---|---|---|
| `type` | slug | One of the eight property types. `other` is left out. |
| `region` | string or `null` | Census region of the state: `Northeast`, `Midwest`, `South` or `West`. `null` when the state is missing or outside the 50 states and DC. |
| `state` | string or `null` | Two-letter state code as filed, one of the 50 states or DC. `null` when missing or outside them (territories such as PR and VI, and foreign codes). |
| `size_band` | string or `null` | Band of the property's size. Sq ft for office, retail, industrial and mixed use. Rooms for lodging. Units for multifamily, self storage and manufactured housing. `null` when size is missing. |
| `built_band` | string or `null` | `before 1980`, `1980 to 1999`, `2000 to 2009` or `2010 and later`. A year built before 1800 reads as missing. |
| `basis` | `"U"` or `"A"` | U: underwritten at securitization. A: an actual operating statement. |
| `year` | integer | U: the year of the first filing that lists the property. A: the year the statement period ends. |
| `ratio` | fraction, 4 places | Operating expenses / effective gross revenue. |
| `per_unit` | dollars, 2 places, or `null` | Operating expenses / size: per sq ft, per unit or per room. |
| `prop` | integer or `null` | A rows: a property number, the same for every statement of one property. It is assigned in build order and means nothing outside this file. U rows: `null`. The site uses it to count each property once in a window of years. |

Size bands:

| Measure | Bands |
|---|---|
| Sq ft | under 25,000; 25,000 to 49,999; 50,000 to 99,999; 100,000 to 249,999; 250,000 and over |
| Units | under 50; 50 to 99; 100 to 249; 250 and over |
| Rooms | under 100; 100 to 199; 200 and over |

Row rules:

- Revenue must be above 0. A ratio below 0.05 or above 1.00 drops the row.
- Zero operating expenses read as missing, so they never produce a ratio.
- U rows: one per property of each unique loan, from the earliest filing. For a portfolio loan, sub-properties with their own revenue and expenses are used; otherwise the portfolio total row.
- A rows: one per property and fiscal year end. The statement period must be 11.5 to 12.5 months long (about 350 to 380 days). One property is the statement key without the year end: origination date, ZIP, type, size and year built. A statement missing one of those falls back to its deal, asset number and property sequence.
- Properties with a type code outside the eight types, defeased properties (status `3`), and properties of excluded or terminated loans are left out.
- Occupancy of 0, below 0 or above 100 is missing; above 1 is divided by 100. Occupancy is cleaned but is not published or used in any figure.

`per_unit` bounds (decision 0012). A value outside the range is set to `null`; the row and its ratio stay.

| Type | Unit | Low | High |
|---|---|---|---|
| Office, retail, mixed use | per sq ft | $0.50 | $60.00 |
| Industrial | per sq ft | $0.20 | $25.00 |
| Multifamily | per unit | $1,000 | $50,000 |
| Self storage | per unit | $100 | $3,000 |
| Manufactured housing | per unit (site) | $200 | $10,000 |
| Lodging | per room | $3,000 | $150,000 |

Counts in version 2026-12: 2,428 rows have no `per_unit`. 1,019 rows have no state and no region (986 filed with no state, 24 PR, 5 VI, and one each of four foreign codes). 1,610 rows have no `built_band`. The 23,238 A rows come from 12,272 properties.

Caveats:

- Filers define revenue and expenses their own way. Some include reserves or management fees and some do not.
- Self storage "units" mixes counts of units with square feet in some filings. The bounds remove the worst of these.
- No names, addresses, ZIP codes, CIKs, trust names or loan identifiers are published. The pipeline refuses to write a file that holds a key named `cik`, `accession`, `zip`, `name`, `address` or `asset_number`.
