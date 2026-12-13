# 0006. Frozen monthly data versions

Date: 2026-12-12

## Context

Past-month loan figures change as late securitizations arrive and as agencies revise series. A citation to a number must keep showing that number.

## Decision

Each refresh writes a new folder, `site/data/v/YYYY-MM/`. It never edits an older folder. Links carry `v=YYYY-MM`. A link with no version opens the latest. The latest two loan-term months are labeled Preliminary.

## Consequences

- A cited link always shows the cited numbers.
- A quiet note appears when a newer version exists.
- The repo grows with each refresh.
- Fixing an error means a new version, not an edit.
