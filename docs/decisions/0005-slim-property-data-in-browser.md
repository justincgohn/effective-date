# 0005. Slim property data in the browser

Date: 2026-12-12

## Context

The compare panel must filter freely by type, region, size and age. Precomputed percentile tables would fix the filter combinations and make the comparison coarse. A server would receive the user's numbers.

## Decision

The site ships a slim property table to the browser: type, region, state, size band, year-built band, basis, year, expense ratio and per-unit expense. The browser computes percentiles. No names, addresses, ZIPs or loan identifiers are published.

## Consequences

- Any filter combination works.
- The file is larger than a table of percentiles.
- Subject inputs stay in the browser.
- The slim columns must be checked so nothing identifying slips in.
