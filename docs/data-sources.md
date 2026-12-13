# Data sources

Every series on the site, with its publisher, code, link, frequency, first date, reuse terms and citation line. All sources are primary publishers. The site never uses FRED, Moody's, ICE BofA or SBA 504 data.

The pipeline fetches each source through `ed.http.fetch`. It sends the declared User-Agent, spaces calls to each host and caches raw downloads outside the repo.

Source keys below are the `source` value in the published series files and the keys of `sources` in `manifest.json`.

## Series

First dates come from the live files checked on 2026-12-12. The pipeline requests every daily and quarterly series from 2016-01-01, so the first date shown is the publisher's, not the site's. 2016-01-01 was a holiday, so the first daily value on the site is 2016-01-04.

### Federal Reserve Board, H.15 (source key `h15`)

Endpoint for all rows in this section: `https://www.federalreserve.gov/releases/h15/data/FRB_h15_xml.zip` (release page: https://www.federalreserve.gov/releases/h15/). Frequency: daily, business days. A no-value day is marked `-9999` with status `ND` or a blank. The pipeline reads these as missing.

| Key | Series code | Description | First date |
|---|---|---|---|
| `prime` | `RIFSPBLP_N.B` | Bank prime loan rate | 1955-08-04 |
| `ust_1y` | `RIFLGFCY01_N.B` | 1-year Treasury constant maturity | 1962-01-02 |
| `ust_2y` | `RIFLGFCY02_N.B` | 2-year Treasury constant maturity | 1976-06-01 |
| `ust_3y` | `RIFLGFCY03_N.B` | 3-year Treasury constant maturity | 1962-01-02 |
| `ust_5y` | `RIFLGFCY05_N.B` | 5-year Treasury constant maturity | 1962-01-02 |
| `ust_7y` | `RIFLGFCY07_N.B` | 7-year Treasury constant maturity | 1969-07-01 |
| `ust_10y` | `RIFLGFCY10_N.B` | 10-year Treasury constant maturity | 1962-01-02 |
| `ust_20y` | `RIFLGFCY20_N.B` | 20-year Treasury constant maturity | 1962-01-02 |
| `ust_30y` | `RIFLGFCY30_N.B` | 30-year Treasury constant maturity | 1977-02-15 |

Reuse terms: Board publications are public domain unless marked. Cite the Board. https://www.federalreserve.gov/disclaimer.htm

Citation text: `Source: Board of Governors of the Federal Reserve System, H.15 Selected Interest Rates (<series>). Data through <Month D, YYYY>.`

### Federal Reserve Bank of New York, reference rates

| Key | Source key | Endpoint | Field | Frequency | First date |
|---|---|---|---|---|---|
| `effr` | `effr` | `https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json?startDate=<start>&endDate=<end>` | `percentRate` | daily | 2000-07-03 |
| target range | `target` | same endpoint | `targetRateFrom`, `targetRateTo` | change events | 2008-12-16 |
| `sofr` | `sofr` | `https://markets.newyorkfed.org/api/rates/secured/sofr/search.json?startDate=<start>&endDate=<end>` | `percentRate` | daily | 2018-04-02 |

The site pulls EFFR from 2016-01-01 (first value 2016-01-04) and the target range from 2008-12-16. Before 2008-12-16 the target was a single rate, not a range, so the site does not use it. SOFR does not exist before 2018-04-02. The site shows `Not published` for earlier dates.

Reuse terms: reuse with attribution. https://www.newyorkfed.org/privacy/termsofuse

Required notice for SOFR, shown verbatim on the methodology page:

> The SOFR is subject to the Terms of Use posted at newyorkfed.org. The New York Fed is not responsible for publication of the SOFR by Effective Date, does not sanction or endorse any particular republication, and has no liability for your use.

Required notice for EFFR, shown verbatim on the methodology page:

> The EFFR is subject to the Terms of Use posted at newyorkfed.org. The New York Fed is not responsible for publication of the EFFR by Effective Date, does not sanction or endorse any particular republication, and has no liability for your use.

Citation text:

- EFFR: `Source: Federal Reserve Bank of New York, Effective Federal Funds Rate. Data through <Month D, YYYY>.`
- Target range: `Source: Federal Reserve Bank of New York, Effective Federal Funds Rate (target range fields). Data through <Month D, YYYY>.`
- SOFR: `Source: Federal Reserve Bank of New York, Secured Overnight Financing Rate. Data through <Month D, YYYY>.`

### Federal Reserve Board, Senior Loan Officer Opinion Survey (source key `sloos`)

Endpoint: `https://www.federalreserve.gov/releases/sloos/data/FRB_SLOOS_xml.zip` (release page: https://www.federalreserve.gov/releases/sloos/). Frequency: quarterly. The unit is net percent of banks. The Board stamps each survey with its quarter end. The pipeline redates it to the last day of the survey month, the first month of the quarter (January, April, July or October), so a fourth-quarter survey stamped 2026-12-31 is stored as 2026-10-31. Publisher first date for all six rows: 2013-12-31 (stored as 2013-10-31).

| Key | Series code | Description |
|---|---|---|
| `std_construction` | `SUBLPDRCSC_N.Q` | Lending standards, construction and land development |
| `std_nonres` | `SUBLPDRCSN_N.Q` | Lending standards, nonfarm nonresidential |
| `std_multifamily` | `SUBLPDRCSM_N.Q` | Lending standards, multifamily |
| `dem_construction` | `SUBLPDRCDC_N.Q` | Loan demand, construction and land development |
| `dem_nonres` | `SUBLPDRCDN_N.Q` | Loan demand, nonfarm nonresidential |
| `dem_multifamily` | `SUBLPDRCDM_N.Q` | Loan demand, multifamily |

Reuse terms: public domain unless marked. https://www.federalreserve.gov/disclaimer.htm

Citation text: `Source: Board of Governors of the Federal Reserve System, Senior Loan Officer Opinion Survey (<series>). Data through <Month D, YYYY>.`

### Federal Reserve Board, charge-off and delinquency rates (source key `chgdel`)

Endpoint: `https://www.federalreserve.gov/releases/chargeoff/data/FRB_CHGDEL_xml.zip` (release page: https://www.federalreserve.gov/releases/chargeoff/). Frequency: quarterly. Seasonally adjusted, all commercial banks, commercial real estate loans. The `%` in each code is part of the code. First date for both rows: 1991-03-31.

| Key | Series code | Description |
|---|---|---|
| `cre_chargeoff` | `STFBQCSX%STFBAILSX_XDO_MA.Q` | Charge-off rate |
| `cre_delinquency` | `STFBQDSX%STFBAILSX_XEOP_XDO_MA.Q` | Delinquency rate |

Reuse terms: public domain unless marked. https://www.federalreserve.gov/disclaimer.htm

Citation text: `Source: Board of Governors of the Federal Reserve System, Charge-Off and Delinquency Rates on Loans and Leases at Commercial Banks (<series>). Data through <Month D, YYYY>.`

### Bureau of Labor Statistics, Producer Price Index (source key `ppi`)

Endpoint: POST `https://api.bls.gov/publicAPI/v1/timeseries/data/` with a JSON body `{"seriesid": [...], "startyear": "...", "endyear": "..."}`. A GET ignores the year range. Version 1 needs no key, allows 10 years per request and 25 queries a day, so the pipeline makes two posts (2016 to last year, then this year) and reuses a day-old copy. Frequency: monthly. The pipeline drops `M13` annual average rows. Each month is dated to its last day, so October 2026 is stored as 2026-10-31.

| Key | Series code | Description | First month |
|---|---|---|---|
| `industrial` | `PCU236211236211` | New industrial building construction | 2007-06 |
| `warehouse` | `PCU236221236221` | New warehouse building construction | 2004-12 |
| `school` | `PCU236222236222` | New school building construction | 2005-12 |
| `office` | `PCU236223236223` | New office building construction | 2006-06 |
| `health_care` | `PCU236224236224` | New health care building construction | 2012-06 |
| `inputs` | `WPUIP2310001` | Inputs to new construction, goods | 1986-06 |

The most recent months are marked preliminary by BLS and are revised for up to four months after first publication.

Reuse terms: public domain, cite BLS. https://www.bls.gov/opub/copyright-information.htm

Citation text: `Source: U.S. Bureau of Labor Statistics, Producer Price Index (<series>). Data through <Month D, YYYY>.`

### SEC EDGAR (source key `sec`)

Form ABS-EE, Exhibit 102 filings for commercial mortgage securitizations. Added in Task 4. Public. Access policy: https://www.sec.gov/os/accessing-edgar-data (declared User-Agent, under 10 requests per second; the pipeline uses 5).

Citation text: `Source: U.S. Securities and Exchange Commission, EDGAR Form ABS-EE, Exhibit 102 (CMBS asset data). Data through <Month D, YYYY>.` The expense page adds ", author's calculations" after the series, in the same words.
