# 0010. Filing sampling

Date: 2026-12-12

## Context

A trust files an Exhibit 102 every month for many years. Downloading and parsing every one is slow and adds little. Securitization values appear in the first filing. Statement history builds up over time.

## Decision

For each trust, keep three kinds of filing:

- The first Exhibit 102, for securitization values.
- The last filing of each calendar year, for statement history.
- The latest filing.

## Consequences

- The pipeline downloads far fewer files and stays well under SEC rate limits.
- A loan that appears and leaves inside one calendar year may have no statement history.
- Actual expenses come from year-end statements only.
