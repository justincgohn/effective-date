# 0011. Note rate scale and pari passu loan matching

Date: 2026-12-13

## Context

The first hand check of version 2026-12 found loan windows worth hundreds of billions of dollars and negative weighted spreads. Two causes.

First, filers write the note rate on three scales: 3.456 (percent), 0.03456 (decimal) and 0.0003456 (decimal divided by 100; for example accession 0001539497-21-000896). Some write 0.

Second, a portfolio loan split across trusts can show a different first property in each trust's filing. The loan key used the first property's ZIP code, so those notes did not match and the loan was counted once per trust.

## Decision

Note rate, in `clean.clean_loan`:

- 0 or below: missing.
- Below 0.0025: multiply by 10,000.
- From 0.0025 to below 0.25: multiply by 100.
- Then keep only rates from 0.5% to 25%; anything else is missing.

The three scales do not overlap for any rate in that range, so the rule is safe to run twice. The stored rows were rescaled once in place with the same function.

Loan matching, in `dedupe.unique_loans`: rows are one loan when they share any of three keys.

1. The existing key: origination date, maturity, note rate and the first property's ZIP, type and size.
2. Origination date, note rate and the first property's underwritten NCF rounded to the dollar. Maturity is left out because some filers report the fully extended date.
3. The same trust and asset number, which names one loan in every filing that trust makes.

## Consequences

- Unique loans fell from 19,368 to 15,196 in version 2026-12.
- Two unrelated loans with the same origination date, rate and NCF to the dollar would merge. That is unlikely enough to accept.
- A loan whose filers disagree on rate or NCF still splits. The 98% floor in decision 0009 limits what such a split can do to LTV.
