# 0002. Primary agencies only

Date: 2026-12-12

## Context

Common aggregators carry the same series, but their terms limit reuse. Moody's forbids reproducing its Baa yields without consent. ICE BofA forbids republishing its spreads. FRED has no general right to republish. No primary history was found for SBA 504 rates.

## Decision

Every series comes from the agency that publishes it: the Federal Reserve Board, the New York Fed, the BLS and the SEC. Moody's, ICE BofA, FRED and SBA 504 are not used.

## Consequences

- Each series can be cited to its publisher.
- Some popular series are missing.
- Each publisher needs its own fetch code and reuse note in `docs/data-sources.md`.
