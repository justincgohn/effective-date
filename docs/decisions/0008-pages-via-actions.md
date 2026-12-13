# 0008. Pages through GitHub Actions from `site/`

Date: 2026-12-12

## Context

GitHub Pages can serve from the repo root or from `docs/` on a branch. The `docs/` folder here holds documentation, not the site.

## Decision

A GitHub Actions workflow deploys the `site/` folder on every push to `main`. The Pages build type is `workflow`.

## Consequences

- The site folder can have its own name and layout.
- Docs and site stay apart.
- Deploys depend on the Actions service.
- A push to `main` publishes at once.
