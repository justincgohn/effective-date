# 0004. Rule-written summaries

Date: 2026-12-12

## Context

Each view needs a short written summary. An AI model would need a key and a server. It could also state things the data does not support.

## Decision

Summaries are built in the browser from fixed templates and rules. Each sentence ties to specific numbers. Rules cover direction words, size thresholds and streaks. All rules live in one file, `site/js/rules.js`, and the methodology page lists them.

## Consequences

- The same inputs always give the same words.
- Every sentence can be checked against the data.
- The prose is plainer than a model would write.
- New kinds of sentence need a new rule and a test.
