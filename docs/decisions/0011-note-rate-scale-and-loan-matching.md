# 0011. Note rate scale and pari passu loan matching

Date: 2026-12-13

## Context

The first hand check of version 2026-12 found loan windows worth hundreds of billions of dollars and negative weighted spreads. Two causes.

First, filers write the note rate on three scales: 3.456 (percent), 0.03456 (decimal) and 0.0003456 (decimal divided by 100; one 2021 filing does this). Some write 0.

Second, a portfolio loan split across trusts can show a different first property in each trust's filing. The loan key used the first property's ZIP code, so those notes did not match and the loan was counted once per trust.

## Decision

Note rate, in `clean.clean_loan`:

- 0 or below: missing.
- Below 0.0025: multiply by 10,000.
- From 0.0025 to below 0.25: multiply by 100.
- Then keep only rates from 0.5% to 25%; anything else is missing.

The three scales do not overlap for any rate in that range, so the rule is safe to run twice. The stored rows were rescaled once in place with the same function.

Loan matching, in `dedupe.unique_loans`: rows are one loan when they share any of three keys.

1. The existing key: origination date, maturity, note rate and the first property's ZIP.
2. Origination date, note rate and the first property's underwritten NCF rounded to the dollar. Maturity is left out because some filers report the fully extended date.
3. The same trust (the same deal since decision 0013), asset number and note rate (two decimals). The rate is needed because some trusts reuse an asset number for a different loan in a later filing (640 of 19,275 trust and asset pairs carry more than one origination date). Without it, one reused number chained seven unrelated loans into one.

## Consequences

- Unique loans fell from 19,368 in the first build of version 2026-12. The count after the fix is in the changelog.
- The note sum keeps one amount per trust. Since decision 0013 this is one amount per deal, so a deal filed under two CIKs is not counted twice. A trust can list a note and its parts under separate asset numbers (for example, a $41M note listed beside its $36M and $5M parts), so summing every asset number would double count. A trust holding two separate notes of one loan is undercounted; the 98% floor does not catch that case.
- Two unrelated loans with the same origination date, rate and NCF to the dollar would merge. That is unlikely enough to accept.
- A loan whose filers disagree on rate or NCF still splits. The 98% floor in decision 0009 limits what such a split can do to LTV.
