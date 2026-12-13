# Methodology

This file says how every figure on Effective Date is built. It is written for appraisers, lenders, assessors and attorneys who need to cite a figure and defend it.

The site page `site/methodology.html` carries the same content. The two are edited by hand and kept in step. Field-level detail for every published file is in [data-dictionary.md](data-dictionary.md). Endpoints, series codes and reuse terms are in [data-sources.md](data-sources.md). The code and these documents are at https://github.com/justincgohn/effective-date (see `docs/`).

## Contents

1. [Dates and versions](#dates-and-versions)
2. [Written summary](#written-summary)
3. [Rates](#rates)
4. [Loan terms](#loan-terms)
5. [Lending conditions](#lending-conditions)
6. [Construction costs](#construction-costs)
7. [Operating expense benchmarks](#operating-expense-benchmarks)
8. [Compare panel](#compare-panel)
9. [Coverage and limits](#coverage-and-limits)
10. [Sources](#sources)
11. [Fixed settings](#fixed-settings)
12. [Checks](#checks)
13. [Design](#design)

## Dates and versions

### The effective date

The home page shows the market as of the end of a chosen month. The range runs from December 2016 to the month of the last SEC filing read. A link carries the month, the property type and the data version: `?date=YYYY-MM&type=<slug>&v=YYYY-MM`.

With no month in the link, the page opens the latest complete month. That is the month before the month the data was built. Version 2026-12 was built on December 13, 2026, so it opens November 2026. December 2026 can still be chosen. While a month is not over, the page says so and lists how far each source runs.

### How each source is dated

Every value is read as the last published observation on or before the end of the chosen month.

| Source | Date stored | Example |
|---|---|---|
| H.15 rates, EFFR, SOFR | The business day of the observation | 2026-12-10 |
| Federal funds target range | The day a new range took effect | 2026-12-10 |
| Senior Loan Officer survey | The last day of the survey month | The fourth-quarter 2026 survey, stamped 2026-12-31 by the Board, is stored as 2026-10-31 |
| Charge-off and delinquency rates | The quarter end | 2026-09-30 |
| Producer price indexes | The last day of the month | October 2026 is stored as 2026-10-31 |
| SEC loan terms | The loan's origination date, grouped by month | |
| SEC expense rows | U: the year of first filing. A: the year the statement period ends | |

The "as of" date in the summary and the rates exhibit is the date of the 10-year Treasury observation used: the last one on or before the month end. For November 2026 that is the last business day of November.

### Publication lag

Each figure is the value for the chosen month as it stands in the current data version. It is not what was published at the time.

Agencies revise. BLS revises producer prices for up to four months. The Board revises bank delinquency for earlier quarters. Loans are securitized months after they close, so later filings add loans to past months.

The site does not model release dates either. A survey dated October 31 was released in early November. A quarter of bank delinquency is released about two months after the quarter ends. A figure shown for a month may not have been public at that month's end.

Two things handle citation drift:

- Every source line says how far that source runs: "Data through Month D, YYYY."
- Every refresh writes a frozen data version in `site/data/v/YYYY-MM/` and never edits an older one. A link with `v=YYYY-MM` shows that version's figures for as long as the site is up. When a newer version exists, the page says so. When a link names a version that does not exist, the page shows the latest data with the note "Version X not found. Showing the latest data."

### Preliminary months

The last two months of loan data are labeled Preliminary. In version 2026-12 those are November and December 2026. Late securitizations are still arriving for those months.

## Written summary

The summary at the top of the home page is written by fixed rules in `site/js/rules.js`. No person or model writes it. It has three to five sentences, in this order:

1. The 10-year Treasury yield on the "as of" date, with its 12-month move.
2. The federal funds target range, and SOFR when it exists.
3. The average note rate and spread on new securitized loans in the three months ending on the month end (or the last SEC filing date, if earlier).
4. The net share of banks tightening or easing standards, from the Senior Loan Officer survey. The survey category follows the property type: multifamily and manufactured housing use the multifamily series; every other type uses nonfarm nonresidential.
5. The delinquency rate on bank commercial real estate loans, as of its quarter, with its 12-month move.

The rules:

- Direction words: "up" or "down" when a change rounds to 5 basis points or more, otherwise "unchanged".
- "Sharply" when a 12-month change is 100 basis points or more.
- A streak sentence ("for the third straight quarter") when the survey shows the same direction for 3 or more quarters in a row. The count runs back from the latest survey on or before the month end, one published survey at a time, and stops at the first survey with a blank value or the other sign. A value of 0 has no direction, so it gets no streak. The count uses every survey in the release, back to the fourth quarter of 2013 when the commercial real estate questions in this form begin, even though the charts start in 2016. If the run reaches that first survey, the sentence says "for at least" that many quarters, because the run may be longer.
- A standards value of exactly 0 reads "no net change".
- The loan sentence is left out when fewer than 10 new loans fall in the three-month window.
- SOFR is left out before April 2, 2018, when it was first published.
- Every number in the summary is read from the same values the sections show.

A 12-month change starts from the date of the value used, the last observation on or before the month end. It compares that value with the last observation on or before the same calendar day 12 months earlier (the last day of the month when that day does not exist). Rates change in basis points; price indexes change in percent. The target range is the exception: it compares the upper bound in force on the month end with the upper bound in force 12 months before the month end.

The rates chart marks four dated events, each from a primary source: the emergency cut on March 15, 2020 (Federal Reserve), the first hike on March 16, 2022 (Federal Reserve), the failure of Silicon Valley Bank on March 10, 2023 (FDIC), and the first cut on September 18, 2024 (Federal Reserve).

## Rates

The rates table shows the federal funds target range, the effective federal funds rate (EFFR), SOFR, the bank prime loan rate and the 5-, 7- and 10-year Treasury constant maturity yields. Each value is the last observation on or before the month end. The 12-month change is in basis points; for the target range it uses the upper bound.

The chart shows the 24 months ending on the "as of" date. The shaded band is the target range. Ticks mark each change in the range.

SOFR shows `Not published` for dates before April 2, 2018. The target range starts on December 16, 2008, when it became a range.

## Loan terms

Loan terms come from Form ABS-EE Exhibit 102 filings with the SEC. These list every loan in a public commercial mortgage-backed securities (CMBS) trust.

### The set

- **Window:** loans originated in the three months ending on the chosen month. The window ending June 2020 holds April, May and June 2020.
- **Property type:** the type of the loan's largest property by securitization value. Codes HC (health care), CH, ZZ and 98 count in "All types" only.
- **One loan, many notes:** a large loan is often split into notes held by several trusts. Each trust reports its own note. The pipeline joins notes into one loan when they share any of three keys, chained together (decision 0011):
  1. origination date, note rate to 4 places, maturity date and the first property's ZIP code;
  2. origination date, note rate to 4 places and the first property's underwritten net cash flow to the dollar;
  3. the same trust and asset number with the note rate to 2 places.
- **Left out:** fully defeased loans and loans with a liquidation code other than partial curtailment.
- **Filings read:** for each trust, its first Exhibit 102, its last filing of each calendar year and its latest filing (decision 0010).

### The figures

| Figure | Formula |
|---|---|
| Loans | Count of unique loans in the window. |
| Total amount | Sum of whole-loan amounts. |
| Average note rate | Note rate weighted by whole-loan amount. |
| Spread over Treasury | Note rate less the Treasury yield at the loan's term, weighted by whole-loan amount, in basis points. |
| Debt service coverage | Median underwritten DSCR on net cash flow. |
| Loan-to-value | Whole-loan amount over securitization value, weighted by whole-loan amount. |
| Debt yield | Median of underwritten NOI over whole-loan amount. |
| Interest only | Share of loans that are interest only for the full term, among loans whose status is known. |
| Amortization | Median original amortization term, amortizing loans only. |
| Loan term | Median original term. |

The page shows terms in years.

### Inputs and cleaning

- **Note rate.** Filers write 3.456, 0.03456 or 0.0003456 for the same rate. Zero or below is missing. Below 0.0025 is multiplied by 10,000. Below 0.25 is multiplied by 100. A result outside 0.5% to 25% is missing.
- **Treasury yield at the term.** A straight-line interpolation of the H.15 constant maturity curve at 1, 2, 3, 5, 7, 10, 20 and 30 years, at the loan term in years. Each point is the latest value on or before the origination date, up to 7 days back. Past the 1-year or 30-year end, the curve is held flat. The spread is rounded to 0.1 basis point.
- **Whole-loan amount.** One trust's note understates LTV and overstates debt yield, so the whole loan is implied from underwritten NCF, DSCR, note rate and amortization (decision 0009). Interest only: NCF / (DSCR x rate). Amortizing: NCF / (DSCR x 12 x factor), where factor = r / (1 - (1 + r)^-n), r is the rate over 12 and n is the amortization in months. With an input missing, the sum of the trusts' note amounts is used. An implied amount below 98% of that note sum is treated as a bad input, and the note sum is used. So is an implied amount above the appraised value (decision 0009).
- **Deals under two CIKs.** Some deals reach EDGAR under two filer numbers (CIKs), for example when a filing agent files one deal's exhibit under another trust. Two sampled filings are treated as one deal when they share at least 5 loans (same asset number, origination date and original amount) and those loans are at least half of the smaller filing. The note sum then counts each note once per deal, not once per CIK (decision 0013).
- **DSCR.** Zero or below is missing. A value of 20 or less is a multiple. Above 20 the value could be a multiple (co-op loans report up to about 85x) or a percentage (185 for 1.85x), so the note sum decides. Read as a multiple, a true percentage implies about 1% of the note sum, so the value is divided by 100 only when the multiple implies under 5% of the note sum. Otherwise it stands as a multiple, and if the amount it implies is under 98% of the note sum, the note sum is used. With no note sum or no implied amount to test, it stands as a multiple (decision 0009).
- **Outliers.** When LTV is above 1.5 or debt yield above 0.5, both are set to missing for that loan. Its rate and spread still count.
- **Portfolio loans.** The portfolio total row is used for value and NOI when the filing has one; otherwise the sub-properties are summed. Sub-properties with no allocated value get no loan-level figures.
- **Interest only.** A loan is interest only when its interest-only period covers the full term, or its amortization is zero. A loan with a partial interest-only period counts as amortizing.

### Thin samples

When fewer than 10 loans fall in the window, the page shows the count and the label "Thin sample" and hides the figures. The small multiples leave those windows blank. A window with no loans at all shows "0 loans".

## Lending conditions

**Senior Loan Officer Opinion Survey.** Quarterly. Net percent of banks: the share reporting tighter standards less the share reporting easier ones, and the share reporting stronger demand less weaker. The table shows standards and demand for construction and land development, nonfarm nonresidential and multifamily loans. Each survey is dated to the end of its survey month (January, April, July or October).

**Charge-off and delinquency rates.** Quarterly, all commercial banks, seasonally adjusted, commercial real estate loans. The table shows each rate as of its latest quarter on or before the month end, with the 12-month change in basis points. These are bank loans, not CMBS loans.

## Construction costs

Six BLS producer price indexes: new industrial, warehouse, school, office and health care building construction, and inputs to new construction (goods). The headline uses the office index for office, the industrial index for industrial, and the inputs index for every other type.

The 12-month change is value / value 12 months earlier, less 1. The chart rebases each index to 100 at its first value on or after the date 24 months before the month end.

## Operating expense benchmarks

### The set

Each row is one property in one year, from Exhibit 102 filings. Two bases:

- **Underwritten (U):** the revenue and expenses the lender underwrote at securitization. The year is the year of the loan's earliest filing in any trust that holds it.
- **Actual (A):** an operating statement the servicer reported later. One row per property and fiscal year end. The statement must cover 11.5 to 12.5 months (about 350 to 380 days). The year is the year the statement ends. A property with statements in more than one year of the window counts once, at its latest year in the window, so every count on the page is a count of properties (decision 0014).

The expense ratio is operating expenses over effective gross revenue. Expenses per unit are operating expenses over the property's size: per sq ft for office, retail, industrial and mixed use; per unit for multifamily, self storage and manufactured housing (sites); per room for lodging.

### Cleaning

- Revenue must be above zero.
- Zero operating expenses are read as missing (`clean_property` in `pipeline/ed/sec/clean.py`). This is a pipeline rule, not part of decision 0012. It changes no figure: a zero would give a 0% ratio, which the 5% floor drops anyway.
- A ratio below 5% or above 100% drops the row.
- Expenses per unit outside these ranges are set to missing. The row and its ratio stay (decision 0012).

| Type | Low | High |
|---|---|---|
| Office, retail, mixed use | $0.50 per sq ft | $60.00 per sq ft |
| Industrial | $0.20 per sq ft | $25.00 per sq ft |
| Multifamily | $1,000 per unit | $50,000 per unit |
| Self storage | $100 per unit | $3,000 per unit |
| Manufactured housing | $200 per site | $10,000 per site |
| Lodging | $3,000 per room | $150,000 per room |

- A year built before 1800 is read as missing.
- Defeased properties and properties of loans that ended are left out.
- For a portfolio loan, sub-properties with their own revenue and expenses are used; otherwise the portfolio total.

Version 2026-12 holds 41,373 rows: 23,238 actual (from 12,272 properties) and 18,135 underwritten. 2,428 rows have no usable expenses per unit.

### What the page shows

- **Default window:** the three full years ending with the year before the data was built. For version 2026-12 that is 2023 to 2025. The year menu also offers windows ending in the current year, labeled "to date"; that year's figures will change.
- **Filters:** property type, region, state, size band, basis and the three-year window. The state menu appears once a region is chosen. It lists a state of that region only when the state has 30 or more properties for the other filters.
- **Hidden figures:** fewer than 30 properties hides a figure. The page shows the count and says how to widen.
- **Quartiles:** the 25th, 50th and 75th percentiles use every value in the set. The method is the standard linear one (Hyndman and Fan type 7).
- **Ratio strip:** a fixed scale from 0% to 100%.
- **Expenses per unit strip:** shown only for a single property type. The scale runs from the 2.5th to the 97.5th percentile of the set, so a few extreme filings do not flatten the rest. Dots beyond either end are drawn at the edge, and a note under the chart counts them. Properties with no usable size are left out.
- **Regions:** small multiples of the ratio by Census region, on one scale. Properties with no state, or a state outside the 50 states and DC, count in the nationwide figures only. A note gives their number. In version 2026-12 there are 1,019 such rows (986 with no state, 24 in Puerto Rico, 5 in the Virgin Islands and 4 with foreign codes).

The page URL carries the filters only: `?type&region&state&size&basis=U|A&years=YYYY-YYYY&v`.

## Compare panel

The compare panel places one subject property among comparable properties.

### Inputs

- Property type (one of the eight types).
- State (one of the 50 states or DC).
- Size in sq ft, units or rooms (optional, a whole number).
- Annual revenue.
- Annual operating expenses.

Commas and a leading dollar sign are accepted. The basis and the year window come from the page filters.

### Checks on the inputs

The panel shows a message and plots nothing when:

- the type or state is missing, or the state is outside the 50 states and DC;
- revenue is blank, not a number, or zero or less;
- expenses are blank, not a number, or negative;
- expenses are more than revenue (a ratio over 100%; exactly 100% is allowed);
- the ratio is under 5%, because the data drops ratios that low as reporting errors;
- size is not a number, is zero or less, or is not a whole number.

### The comparison set

The set starts with the subject's type and state, its size band and the three years ending with the page's last year, on the page's basis. Until the set has 30 properties, it widens one step at a time, in this order:

1. State to the state's Census region.
2. Size band to all sizes (only if a size was entered).
3. Three years to five years ending in the same year, not before the data's first year.

The size step is skipped when no size was entered. The year step is skipped when the data does not reach back earlier than the three-year start. The state step is always taken when the set is short. The basis never widens. Each step taken adds a sentence to the result: "There were too few comparable properties in Texas, so the set was widened to the South." If the set still has fewer than 30 properties after every step, no percentile is given.

### The percentile

The percentile is the share of the set at or below the subject, times 100, rounded to a whole number. A subject above every property in the set reads "above every comparable property" (100th). A subject below every one reads "below every comparable property" (0th). Any other result is held to the 1st through 99th, so a tie with the highest or lowest value never reads as an extreme.

Expenses per unit are ranked only when a size was entered and at least 30 properties in the set have a usable figure. Otherwise the result says how many do.

The result names its scope: basis, years and the SEC data-through date. While a subject is ranked, the two strips show its comparison set, and the expenses per unit scale is fixed to the set's 2.5th to 97.5th percentile. A subject past either end is drawn at the edge, and the note says so.

### Privacy

The panel says: "Your numbers stay in this browser. Nothing is sent or saved."

That is enforced in the code:

- The page loads its data files once, then makes no network request when a subject is entered.
- The subject is never written to the URL, cookies, local storage or session storage. `site/js/compare.js` does not touch any of them. Only the page filters go in the URL.
- The site has no analytics, no third-party scripts, no CDN and no hosted fonts.
- The tests in `site/tests/compare.test.mjs` trap storage, cookies, the URL and history while a subject is checked, and scan `compare.js` and `expenses.js` for any storage, cookie or network call.

## Coverage and limits

- **Securitized loans only.** CMBS loans skew toward larger, more stabilized and more financeable property. Bank, life company, agency and debt fund loans are not included. Loan terms and expenses describe that market, not every property.
- **Definitions vary by servicer.** Revenue, operating expenses, NOI and NCF follow the filing schema, but servicers fill it in their own way. Some include management fees or reserves and some do not.
- **Underwritten figures are a lender's view.** They are set at securitization and are not updated.
- **Size fields are noisy.** Some self storage filings put square feet in the unit field. The per-unit bounds remove the worst cases.
- **Agency loans are out.** Fannie Mae and Freddie Mac multifamily securities are not registered with the SEC and do not file Exhibit 102, so multifamily coverage is thinner than the market.
- **No cap rates.** The site does not publish or derive a capitalization rate (decision 0001).
- **Not an appraisal.** The site reports public data. It does not replace an appraiser's market analysis.

## Sources

All sources are primary publishers. The site does not use FRED, Moody's, ICE BofA or SBA 504 data. Full endpoints and series codes are in [data-sources.md](data-sources.md).

| Publisher | Series | Link | Frequency | Site start | Reuse terms |
|---|---|---|---|---|---|
| Board of Governors of the Federal Reserve System | H.15 Selected Interest Rates: prime and Treasury constant maturities, 1 to 30 years | https://www.federalreserve.gov/releases/h15/ | Daily | January 4, 2016 | Public domain unless marked; cite the Board |
| Federal Reserve Bank of New York | Effective Federal Funds Rate, with target range fields | https://www.newyorkfed.org/markets/reference-rates/effr | Daily; range on change | January 4, 2016 (EFFR); December 16, 2008 (range) | Reuse with attribution under the NY Fed Terms of Use |
| Federal Reserve Bank of New York | Secured Overnight Financing Rate | https://www.newyorkfed.org/markets/reference-rates/sofr | Daily | April 2, 2018 | Reuse with attribution under the NY Fed Terms of Use |
| Board of Governors of the Federal Reserve System | Senior Loan Officer Opinion Survey | https://www.federalreserve.gov/releases/sloos/ | Quarterly | October 2013 survey (charts from 2016) | Public domain unless marked; cite the Board |
| Board of Governors of the Federal Reserve System | Charge-Off and Delinquency Rates on Loans and Leases at Commercial Banks | https://www.federalreserve.gov/releases/chargeoff/ | Quarterly | First quarter 2016 | Public domain unless marked; cite the Board |
| U.S. Bureau of Labor Statistics | Producer Price Index, construction | https://www.bls.gov/ppi/ | Monthly | January 2016 | Public domain; cite BLS |
| U.S. Securities and Exchange Commission | EDGAR Form ABS-EE, Exhibit 102 | https://www.sec.gov/edgar/search/ | Monthly filings | Loans originated from December 2016; expense years from 2015 | Public; SEC access policy |

Every exhibit has a source line in this form: `Source: <publisher>, <series>. Data through <Month D, YYYY>.`

### New York Fed notices

> The SOFR is subject to the Terms of Use posted at newyorkfed.org. The New York Fed is not responsible for publication of the SOFR by Effective Date, does not sanction or endorse any particular republication, and has no liability for your use.

> The EFFR is subject to the Terms of Use posted at newyorkfed.org. The New York Fed is not responsible for publication of the EFFR by Effective Date, does not sanction or endorse any particular republication, and has no liability for your use.

## Fixed settings

These settings were fixed in the plan and are the ones the code uses.

| Item | Setting |
|---|---|
| Loan-term window | Trailing three origination months ending on the chosen month |
| Thin sample | Loan terms: fewer than 10 loans shows the count and "Thin sample". Expenses: fewer than 30 properties hides the figure. Compare: widens until at least 30 |
| Size bands, sq ft | under 25,000; 25,000 to 49,999; 50,000 to 99,999; 100,000 to 249,999; 250,000 and over |
| Size bands, units | under 50; 50 to 99; 100 to 249; 250 and over |
| Size bands, rooms | under 100; 100 to 199; 200 and over |
| Year-built bands | before 1980; 1980 to 1999; 2000 to 2009; 2010 and later |
| Regions | Census regions: Northeast, Midwest, South, West. A state is shown only where it has 30 or more properties |
| Spread tenor | Straight-line interpolation of the H.15 curve (1, 2, 3, 5, 7, 10, 20, 30 years) at the loan term, on the origination date or the prior business day, in basis points |
| Whole-loan amount | Decision 0009 |
| Filing sampling | Decision 0010 |
| Publishing | GitHub Actions deploys `site/` to Pages (decision 0008) |
| Fonts | Source Serif 4 and IBM Plex Sans, SIL Open Font License 1.1, self-hosted |
| Palette | Paper #F6F1E7, ink #1B1A17, muted ink #5E5A52, rule #D9D1C2, accent #9C2F1F, compare #2F5D7C. Dark: paper #16150F, ink #ECE6D8 |

Census regions by state:

| Region | States |
|---|---|
| Northeast | CT, ME, MA, NH, RI, VT, NJ, NY, PA |
| Midwest | IL, IN, MI, OH, WI, IA, KS, MN, MO, NE, ND, SD |
| South | DE, DC, FL, GA, MD, NC, SC, VA, WV, AL, KY, MS, TN, AR, LA, OK, TX |
| West | AZ, CO, ID, MT, NV, NM, UT, WY, AK, CA, HI, OR, WA |

Project rules that bind every page and file:

- Public data only. No secrets or keys in the repository. No paid services.
- Every request sends the User-Agent `CRE-data-research-script research@example.org`. SEC requests run at 5 per second, under the SEC limit of 10.
- Primary publishers only. No FRED, Moody's, ICE BofA or SBA 504.
- No cap rate anywhere: no field, no chart, no derived value.
- Byline: Justin C Gohn CRE MAI, linked to https://justingohn.com. No sales call to action, and no firm named.
- The compare note reads exactly: "Your numbers stay in this browser. Nothing is sent or saved."
- No analytics, third-party scripts, CDN or hosted fonts. Fonts and D3 are in `site/vendor/`.
- No names, addresses, ZIP codes, CIKs, trust names or loan identifiers in any published data file. The pipeline refuses to write a file holding a key named `cik`, `accession`, `zip`, `name`, `address` or `asset_number`.
- Every displayed number has a source line beneath its chart or table.
- Dates run from December 2016 to the latest month with data, at month-end resolution.
- Property types and URL slugs: `all`, `office`, `retail`, `industrial`, `multifamily`, `lodging`, `mixed-use`, `self-storage`, `manufactured-housing`.
- Data versions are frozen. The latest two loan months are labeled Preliminary.
- Raw downloads are cached outside the repository and never committed.
- Plain literal words, short sentences, no em dashes.

## Checks

### Version 2026-12, loan window note rate (2026-12-13)

Cell: industrial, trailing three-month window ending June 2020. The published window has two loans.

Each loan was found in its trust's public Exhibit 102 filing on SEC EDGAR, and its raw note rate was read straight from the filing's `exh_102.xml` with a throwaway script, not through the pipeline's parser. Anyone can repeat the check from the public filings. The trust and filing numbers are not printed here, because the project publishes no loan identifiers.

| Field | First loan | Second loan |
|---|---|---|
| Raw XML rate | 0.04040000 | 0.04657700 |
| Cleaned rate | 4.04% | 4.6577% |
| Original amount | $6,630,000 | $8,250,000 |
| Implied whole amount | $6,625,621 | $8,258,852 |

Compared: the hand-weighted note rate against the published `rate_w` for the window.

Weighted by implied whole amount: (4.04 x 6,625,621 + 4.6577 x 8,258,852) / 14,884,473 = 4.3827%.

Published `rate_w`: 4.382739. Match.

The implied amounts sit within 0.1% of the original loan amounts, as they should for loans with no pari passu notes elsewhere.

### Version 2026-12, expense cell median (2026-12-13)

Cell: office, Texas, actual statements (basis A), fiscal year ending 2023.

Compared: the row count and median expense ratio rebuilt by hand from the stored statements against the published rows in `expenses.json`. The statements come from public Exhibit 102 filings on SEC EDGAR.

A throwaway script rebuilt the cell from the stored property statements: one record per property and year-end, a statement period of 350 to 380 days, revenue above zero, and an expense ratio from 0.05 to 1.00.

- Rows: 18 by hand, 18 in `expenses.json`.
- Median expense ratio: 0.457063 by hand, 0.45705 from the published rows.

The difference is in the fifth decimal. `expenses.json` stores each ratio rounded to four places. The page shows the ratio to one decimal of a percent (45.7%), so the two match to the displayed precision.

Re-checked after the property count change (decision 0014). Two of the 18 rows are statements of one property, with two year ends in 2023. The page now counts that property once, using its later statement, so it shows 17 properties and a median of 45.7% (0.4567). The published rows and the hand rebuild still match.

Expenses per sq ft, unit, site or room outside a plausible range for the property type are set to missing; the row and its ratio are kept. See decision 0012.

### What the first hand check and review caught

The first build of version 2026-12 failed the hand check. Two faults were found and fixed before the version was published.

1. **Note rate scale.** Filers write the same rate three ways: 3.456 (percent), 0.03456 (decimal) and 0.0003456 (decimal divided by 100). The pipeline scaled only the first two. The third read as 0.03456%, which made implied whole-loan amounts 100 times too large. 599 of 122,717 stored loan rows were rescaled and 15 set to missing (rates of zero or outside 0.5% to 25%). See decision 0011.
2. **Pari passu matching.** Each trust holding a note in a portfolio loan can list a different first property, so matching on the first property's ZIP code missed them. The same loan was counted once per trust. Loans now also match on origination date, note rate and underwritten NCF to the dollar. Unique loans fell from 19,368 to 16,059. See decision 0011.

A code review then found that matching on trust and asset number alone chained unrelated loans together, because some trusts reuse an asset number for a different loan in a later filing. That key now also needs the same note rate. Both checks above were re-run after this fix with the same results.

A third rule came from the same review: an implied whole-loan amount below 98% of the notes the trusts hold is treated as a bad input, and the note sum is used. See decision 0009.

A final review found that some deals are filed under two CIKs. Each note in those deals was counted twice, the doubled note sum beat the 98% floor, and correct implied amounts were thrown out. 478 loans showed an LTV above 100%. Filings are now grouped into deals by the loans they share, and an implied amount above the appraised value also falls back to the note sum. Unique loans went from 16,059 to 16,033, and loans above 100% LTV from 478 to 71. 428 shown windows moved by more than 0.05 point of LTV. For example, all types in the window ending March 2019 went from 73.1% to 55.8%. Every build now stops if a shown window is above 100% LTV, if more than 1% of loans are above 100%, or if two deal keys still share 10 or more loans. The two hand checks above were re-run after this fix with the same results. See decision 0013.

A re-review then found that co-op loans were read at the wrong DSCR scale. Co-op loans report real DSCRs of up to about 85x. The rule divided any DSCR above 20 by 100, so those loans implied a whole loan about 100 times the note sum. Three of them landed under the appraised value and showed LTVs of 84% to 100%. The note sum now decides the scale of a DSCR above 20 (see DSCR above). 161 windows changed. Most are in the other group (health care, co-op and unclassified loans), which counts in all types but is never shown by itself: its window ending February 2018 went from 76.6% to 36.5%, and January 2018 from 77.7% to 48.4%. On the site, all types moved 0.8 point of LTV or less, and the March 2019 figure stays 55.8%. A few multifamily and mixed-use windows moved only in median DSCR, for example multifamily in the window ending May 2017 from 1.73x to 2.04x. Every build now also stops if an implied whole loan is more than 75 times its note sum. The two hand checks above are unchanged. See decisions 0009 and 0013.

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
