# 0003. Static site with an offline pipeline

Date: 2026-12-12

## Context

The tool must cost nothing to run, need no server and keep a user's subject numbers private. Raw SEC filings are large and slow to parse.

## Decision

A Python pipeline runs on the owner's Mac and writes small JSON files. The site is plain HTML, CSS and ES modules with D3 copied into the repo. There is no build step. GitHub Pages serves it.

## Consequences

- No server, no API key, no hosting bill.
- Data is only as fresh as the last manual refresh.
- Subject numbers never leave the browser.
