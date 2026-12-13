# Effective Date

Effective Date shows commercial real estate market conditions as of a chosen month. It also shows operating expense benchmarks, with a private comparison to a subject property.

Live site: https://justincgohn.github.io/effective-date/

## Who it is for

Appraisers, lenders, assessors and attorneys who need a dated, citable view of the market. Every number comes from a public primary source and carries a source line.

## What it holds

- Rates: federal funds, prime, SOFR and the Treasury curve.
- Lending conditions: the Senior Loan Officer survey, and commercial real estate delinquency and charge-offs.
- Construction costs: BLS producer price indexes.
- Loan terms and operating expenses by property type, from SEC ABS-EE Exhibit 102 filings.

Subject numbers typed into the compare panel stay in the browser. Nothing is sent or saved.

## Layout

- `site/` is the published site. It is plain HTML, CSS and ES modules. There is no build step.
- `pipeline/` is the Python data pipeline. It runs offline on the owner's Mac.
- `docs/` holds the spec, the plan, decision records and data documentation.

## Documentation

- [docs/methodology.md](docs/methodology.md): how every figure is built, the dating rules, the expense and compare rules, coverage limits, sources and the hand checks. The site's methodology page carries the same text.
- [docs/data-dictionary.md](docs/data-dictionary.md): every published data file and field, with units and formulas.
- [docs/data-sources.md](docs/data-sources.md): every endpoint, series code, first date and reuse term.

## Run the tests

```
uv run pytest
node --test 'site/tests/*.test.mjs'
```

## Refresh the data

Run once a month, by hand:

```
uv run python -m ed refresh
```

The command pulls every source, writes a new frozen folder at `site/data/v/YYYY-MM/` and prints a summary of what changed. It never edits an older version.

Then:

1. Read the change summary. Check the numbers that moved most.
2. Add a dated entry to `CHANGELOG.md`.
3. Commit the new data folder and the changelog.
4. Push to `main`. GitHub Actions publishes `site/` to Pages.

## License

Code is MIT. Data keeps each publisher's terms. See `LICENSE` and `docs/data-sources.md`.
