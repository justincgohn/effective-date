"""Paths, identity, rate limits, property type map, bands and thresholds."""

from pathlib import Path

CACHE_DIR = Path.home() / "Library" / "Caches" / "effective-date"

USER_AGENT = "CRE-data-research-script research@example.org"

# Schema property type code to site slug. Codes outside the eight named
# types map to "other" (counts in "all" only). Codes not in the schema list
# are left out, so a lookup returns None and the property is dropped.
TYPE_MAP: dict[str, str] = {
    "OF": "office",
    "RT": "retail",
    "IN": "industrial",
    "WH": "industrial",
    "MF": "multifamily",
    "LO": "lodging",
    "MU": "mixed-use",
    "SS": "self-storage",
    "MH": "manufactured-housing",
    "HC": "other",
    "CH": "other",
    "ZZ": "other",
    "98": "other",
}

# Each band: (label, low inclusive, high inclusive or None for open-ended).
SIZE_BANDS: dict[str, list[tuple[str, int, int | None]]] = {
    "sqft": [
        ("under 25,000", 0, 24_999),
        ("25,000 to 49,999", 25_000, 49_999),
        ("50,000 to 99,999", 50_000, 99_999),
        ("100,000 to 249,999", 100_000, 249_999),
        ("250,000 and over", 250_000, None),
    ],
    "units": [
        ("under 50", 0, 49),
        ("50 to 99", 50, 99),
        ("100 to 249", 100, 249),
        ("250 and over", 250, None),
    ],
    "rooms": [
        ("under 100", 0, 99),
        ("100 to 199", 100, 199),
        ("200 and over", 200, None),
    ],
}

# Plausible annual operating expenses per sq ft, unit, site or room, by type
# (low and high, inclusive). A per-unit figure outside its range is set to
# missing; the row and its expense ratio are kept. See decision 0012.
PER_UNIT_BOUNDS: dict[str, tuple[float, float]] = {
    "office": (0.50, 60.0),
    "retail": (0.50, 60.0),
    "mixed-use": (0.50, 60.0),
    "industrial": (0.20, 25.0),
    "multifamily": (1_000.0, 50_000.0),
    "self-storage": (100.0, 3_000.0),
    "manufactured-housing": (200.0, 10_000.0),
    "lodging": (3_000.0, 150_000.0),
}

BUILT_BANDS: list[tuple[str, int, int | None]] = [
    ("before 1980", 0, 1979),
    ("1980 to 1999", 1980, 1999),
    ("2000 to 2009", 2000, 2009),
    ("2010 and later", 2010, None),
]

# U.S. Census regions by state and District of Columbia.
REGION_OF_STATE: dict[str, str] = {
    **dict.fromkeys(
        ["CT", "ME", "MA", "NH", "RI", "VT", "NJ", "NY", "PA"], "Northeast"
    ),
    **dict.fromkeys(
        ["IL", "IN", "MI", "OH", "WI", "IA", "KS", "MN", "MO", "NE", "ND", "SD"],
        "Midwest",
    ),
    **dict.fromkeys(
        [
            "DE", "DC", "FL", "GA", "MD", "NC", "SC", "VA", "WV",
            "AL", "KY", "MS", "TN", "AR", "LA", "OK", "TX",
        ],
        "South",
    ),
    **dict.fromkeys(
        [
            "AZ", "CO", "ID", "MT", "NV", "NM", "UT", "WY",
            "AK", "CA", "HI", "OR", "WA",
        ],
        "West",
    ),
}

MIN_LOANS = 10
MIN_PROPS = 30

# Series start. Daily and quarterly series are cut here so the published
# files stay small. The loan window starts December 2016; the earlier months
# give the spread calculation a prior business day to read.
SERIES_START = "2016-01-01"
LOAN_START = "2016-12"  # first origination month in loans.json
SOFR_START = "2018-04-02"
# The Fed first published the target range on this date.
TARGET_START = "2008-12-16"
