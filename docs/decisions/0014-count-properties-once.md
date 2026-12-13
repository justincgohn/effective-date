# 0014. Count each property once on the actual basis

Date: 2026-12-13

## Context

The expense set has one actual (A) row per property and fiscal year end. A three-year window can hold up to three statements of one property. The page labeled every count "properties" and hid a figure below 30. On the actual basis those were counts of statements, so one property could count up to three times. The 30 minimum then meant as few as 10 properties.

## Decision

- Each A row carries a property number, `prop`. Every statement of one property gets the same number. U rows carry `null`.
- One property is the statement key without the year end: origination date, ZIP, type, size (sq ft or units) and year built. A statement missing one of those falls back to its deal, asset number and property sequence.
- The number is assigned in build order. It is an integer with no meaning outside one version of `expenses.json`. It is not a loan identifier.
- In the browser, the one filter that feeds every count, median, strip and compare search keeps only each property's latest statement among the rows that pass the filters. Every count on the page is then a count of properties, and the 30 minimum means 30 properties.

## Consequences

- Version 2026-12: 23,238 A rows come from 12,272 properties.
- For the default window (2023 to 2025), the actual basis holds 8,992 statements from 5,858 properties. Type and state cells with 30 or more go from 92 to 51. More cells are hidden or widened, which is the honest result.
- The office, Texas, 2023 hand check has 18 statements from 17 properties. The page shows 17.
- The key can split one property in two when a filer changes its size or year built between statements. It can join two properties only if they share origination date, ZIP, type, size and year built.
