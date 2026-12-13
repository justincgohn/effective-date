# 0007. Three-year expense window

Date: 2026-12-12

## Context

Operating expenses, insurance above all, rose sharply after 2019. A pool that blends 2017 and 2025 would mislead.

## Decision

Expense benchmarks use three calendar years. The default is the three years ending at the latest full year. The user can pick another three-year window. Every figure and the compare paragraph name the years. If the comparison set is too small, the last widening step is a five-year window, and the paragraph says so.

## Consequences

- Benchmarks tie to a date, like the rest of the tool.
- Samples are smaller than with all years pooled.
- Thin cells hide the figure instead of showing a weak one.
