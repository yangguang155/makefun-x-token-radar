# Build notes — Pre-Token Observatory

Entry for make.fun bounty `token-radar-01` (free, entry_fee null verified via
the requirements API, $1,325 across 10 places, deadline 2026-12-14T10:00Z).
Built fresh for this bounty; the kit starter was read for the gate's shape
only — model, dashboard and farm plans are original. `vendor/makefun-board.ts`
is the kit file copied unchanged, as the rules require.

## Design choices

- **Peer calibration instead of an invented multiple.** The snapshot's 45
  live-token protocols (TVL ≥ $50M, CEX excluded) give category mcap/TVL
  medians, winsorised and shrunk toward the global median 0.082 by n/(n+4).
  Risk Curators has no live peer, so its giants honestly borrow the global
  median and carry confidence B, not A.
- **Board = watchlist whole + early radar below the floor (174 rows).**
  Large non-watchlist protocols were deliberately excluded: the house left
  them out for a parent-protocol reason the snapshot does not carry, and
  ranking them would double-count a parent's TVL (e.g. a $2.76B curator
  sub-product). Wrapped/staked/bridged categories, versioned names,
  product words and exchange prefixes are excluded from the early set.
- **Dashboard as an observatory**: scatter of implied value vs. age (click
  a dot), search/category/chain/tier filters, four sorts, sticky detail
  with factor bars, bear/base/bull scenarios, 7-step farm plan, a
  methodology card with every category multiple, and the live-token set
  shown apart as calibration evidence. Deep links (#detail=, #cat=) drive
  the screenshots.
- **Farm plans** derive from each protocol's record: category picks the
  core action, TVL the capital tier ($60–$500), first chain the venue and
  gas band, age the holding window; every step states cost and time, and
  one step is the category's specific risk (curator allocation, RWA
  redemption, leverage, depeg).

## Verification performed

- `node main.ts --input <kit snapshot>` with `MAKEFUN_OUTPUT_DIR=out`:
  758 protocols, watchlist 40/40, 174 rows, #1 Steakhouse Financial
  $223,694,660. Board self-check (coverage, ranks 1..N, non-rising implied
  values, farm-step count/length) passes; farm steps 164–299 chars.
- Dashboard source 25 KB total (under the 64 KB dossier text cap), zero
  http(s) references in dashboard files.
- Three 1440×900 screenshots rendered in a real Chromium from the built
  `out/` and visually inspected (board, Gauntlet detail, RWA filter);
  fixed an age-formatting bug and a filter/detail mismatch found that way.
- `dossier.json` written last by `buildDossier`; ~0.98 MB, under the
  1.5 MiB cap.
