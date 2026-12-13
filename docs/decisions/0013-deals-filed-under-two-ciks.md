# 0013. Deals filed under two CIKs, and a build-time sanity check

Date: 2026-12-13

## Context

The pipeline treated each SEC filer (CIK) as one trust. Some deals reach EDGAR under two CIKs.

- A filing agent can file one deal's Exhibit 102 under another trust's CIK. That filing then carries the first deal's loans, row for row.
- A depositor or co-registrant CIK can file a deal's exhibit once, beside the trust's own filings.

The note sum keeps one amount per trust (decision 0011). With one deal under two keys, every note in that deal was counted twice. The note sum doubled. The 98% floor in decision 0009 then saw the correct implied amount as too small and threw it away for the doubled sum. The result was LTVs above 100%. In the first build, 478 loans (3.3% of loans with an LTV) were above 100%, and windows such as lodging in September 2021 (106%) and all types in March 2019 (73%) were wrong.

A list of paired CIKs kept by hand would go stale and would be a table of identifiers. The pairing has to come from the filings.

## Decision

### Deal keys from shared loan rows

Each sampled filing gets a deal key. Two filings belong to one deal when they list many of the same loans. A loan row is the triple (asset number, origination date, original amount).

Two filings join when they share at least 5 such rows, and the shared rows are at least half of the smaller filing.

- Why 5: across all pairs of CIKs in the store, different deals share 1 to 3 rows by chance (62 pairs share 1, 8 share 2, 3 share 3). Pairs that are one deal share 20 or more. No pair falls between 4 and 19. Five sits above chance with room to spare.
- Why half: a depositor CIK can file for two different deals. Each of its filings matches one deal almost fully and the other not at all, so the half test keeps the two deals apart. A pair that shares a few loans, such as a deal and a later deal holding notes of the same loans, also stays apart.

The match is made per filing, not per CIK. Joining whole CIKs would chain unrelated deals through a depositor that filed for both.

A cluster of filings takes the CIK with the most filings in it as its deal key. Ties go to the CIK with more filings overall, then the larger CIK number. Every place that keyed on the trust now keys on the deal: the asset-number match, the note sum, and the property statement fallback key.

In version 2026-12 this moves 18 of 2,537 sampled filings to another deal key. 389 CIKs become 385 deals. The keys are worked out at build time and are never written to a file.

### A ceiling on the implied amount

An implied whole-loan amount above the appraised value falls back to the note sum. A whole loan larger than the property's value means a bad NCF or DSCR, often off by a factor of 100. The ceiling did not catch every such case: a DSCR read at the wrong scale can still land under the value. Decision 0009 now fixes the DSCR scale itself, and sanity rule 4 below checks for it. This sits beside the 98% floor in decision 0009.

### Build-time sanity check

`pipeline/ed/sec/sanity.py` runs on every build. Any failure stops the build and names the problem.

1. No shown window may have a weighted LTV above 100%. A window is shown when it has 10 or more loans (`MIN_LOANS`, and `THIN_LOANS` on the site). The weighted LTV of ten or more securitized loans cannot be above 100%: rated CMBS loans are underwritten well under that.
2. No more than 1% of loans with an LTV may be above 100%. The double count put 3.3% there. After this fix 0.49% remain (71 of 14,552, after the DSCR scale fix in decision 0009). These are single bad values on the note basis, spread over 55 deals, and they cannot move a window by much. A rise above 1% means a new systematic fault.
3. No two deal keys may share 10 or more identical loan rows. Chance overlap between different deals is 3 rows at most, and one deal under two keys shares 20 or more. Ten sits in the empty gap. This catches a deal that the half test failed to join.
4. No loan on the implied basis may have a whole loan more than 75 times its note sum (`MAX_NOTE_MULTIPLE`, added 2026-12-13). A whole loan about 100 times the notes is the mark of a DSCR read at the wrong scale (decision 0009); the build before that fix had 3 such loans. In version 2026-12 the largest real multiple is about 62 times, a large loan split across many trusts. The next is about 30 times, and 99.9% of implied loans are under 14 times. 75 leaves room above the largest real case. A real loan above 75 times would stop the build for a manual look. Notes-basis loans are skipped, since their whole loan is the note sum.

A test also checks the published `loans.json` of the latest version against rule 1.

## Consequences

- Each note is counted once per deal, so the 98% floor works as meant.
- Version 2026-12 was rebuilt in place before it was ever published. 1,210 type-month windows were compared; the changes are in the CHANGELOG and the final fix report.
- A misfiled filing may have taken the place of the receiving trust's own year-end filing (decision 0010 samples the first, the last of each year and the latest filing per CIK). That trust can then miss one year of statements.
- The thresholds rest on the overlap counts above. If a later store shows overlaps between 4 and 19, the rule needs a fresh look.
