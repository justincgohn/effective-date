# 0012. Per-unit plausibility bounds

Date: 2026-12-13

## Context

The first expense page showed per-unit figures no property could have. Self storage had a cluster near $4 per unit, below a main body starting near $400. The likely cause is square feet written in the unit field. Mixed use ran as high as $14,290 per sq ft, likely properties sized in units rather than square feet. The expense ratio of these rows looked normal. Only the size was wrong.

## Decision

Each property type has a range of plausible annual operating expenses per sq ft, unit, site or room. The bounds are inclusive and live in `config.PER_UNIT_BOUNDS`.

| Type | Low | High | Per |
|---|---|---|---|
| Office, retail, mixed use | $0.50 | $60 | sq ft |
| Industrial | $0.20 | $25 | sq ft |
| Multifamily | $1,000 | $50,000 | unit |
| Self storage | $100 | $3,000 | unit |
| Manufactured housing | $200 | $10,000 | site |
| Lodging | $3,000 | $150,000 | room |

A per-unit figure outside its range is set to missing in `expenses._row`. The row and its expense ratio are kept.

## Consequences

- Version 2026-12 was rebuilt with the bounds. 645 of 39,591 per-unit figures were dropped: self storage 231, lodging 151, retail 82, mixed use 72, multifamily 65, manufactured housing 20, industrial 13 and office 11. No ratio changed.
- A per-unit cell can now have fewer properties than the ratio cell for the same filters. The page shows each count.
- The size band still comes from the reported size, so a row with a wrong size can sit in the wrong size band. Its ratio is still plausible, so it stays.
- The bounds are judgment. A real property outside them loses its per-unit figure, not its ratio.
