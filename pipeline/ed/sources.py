"""Source notes for manifest.json. Text matches docs/data-sources.md."""

FED = "Board of Governors of the Federal Reserve System"
NYFED = "Federal Reserve Bank of New York"

SOURCES = {
    "h15": {
        "publisher": FED,
        "series": "H.15 Selected Interest Rates",
        "url": "https://www.federalreserve.gov/releases/h15/",
        "citation": f"Source: {FED}, H.15 Selected Interest Rates (<series>). Data through <Month D, YYYY>.",
    },
    "effr": {
        "publisher": NYFED,
        "series": "Effective Federal Funds Rate",
        "url": "https://www.newyorkfed.org/markets/reference-rates/effr",
        "citation": f"Source: {NYFED}, Effective Federal Funds Rate. Data through <Month D, YYYY>.",
    },
    "target": {
        "publisher": NYFED,
        "series": "Effective Federal Funds Rate (target range fields)",
        "url": "https://www.newyorkfed.org/markets/reference-rates/effr",
        "citation": (f"Source: {NYFED}, Effective Federal Funds Rate (target range fields). "
                     "Data through <Month D, YYYY>."),
    },
    "sofr": {
        "publisher": NYFED,
        "series": "Secured Overnight Financing Rate",
        "url": "https://www.newyorkfed.org/markets/reference-rates/sofr",
        "citation": f"Source: {NYFED}, Secured Overnight Financing Rate. Data through <Month D, YYYY>.",
    },
    "sloos": {
        "publisher": FED,
        "series": "Senior Loan Officer Opinion Survey",
        "url": "https://www.federalreserve.gov/releases/sloos/",
        "citation": (f"Source: {FED}, Senior Loan Officer Opinion Survey (<series>). "
                     "Data through <Month D, YYYY>."),
    },
    "chgdel": {
        "publisher": FED,
        "series": "Charge-Off and Delinquency Rates on Loans and Leases at Commercial Banks",
        "url": "https://www.federalreserve.gov/releases/chargeoff/",
        "citation": (f"Source: {FED}, Charge-Off and Delinquency Rates on Loans and Leases at "
                     "Commercial Banks (<series>). Data through <Month D, YYYY>."),
    },
    "ppi": {
        "publisher": "U.S. Bureau of Labor Statistics",
        "series": "Producer Price Index",
        "url": "https://www.bls.gov/ppi/",
        "citation": "Source: U.S. Bureau of Labor Statistics, Producer Price Index (<series>). Data through <Month D, YYYY>.",
    },
    "sec": {
        "publisher": "U.S. Securities and Exchange Commission",
        "series": "EDGAR Form ABS-EE Exhibit 102 filings, commercial mortgage-backed securities",
        "url": "https://www.sec.gov/edgar/search/",
        "citation": ("Source: U.S. Securities and Exchange Commission, EDGAR Form ABS-EE Exhibit 102 "
                     "filings, commercial mortgage-backed securities. Data through <Month D, YYYY>."),
    },
}
