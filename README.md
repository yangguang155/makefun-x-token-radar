# Pre-Token Observatory

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/yangguang155/makefun-x-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/yangguang155/makefun-x-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar that lets the market price its own peers. It reads the
sealed DefiLlama snapshot, finds every protocol that **records no token** and
is not a wrapped, staked or bridged product of one that trades, and ranks
174 of them (the whole 40-protocol watchlist plus 134 early protocols below
the $50M floor) by implied launch value — each with a concrete farm plan.

![Board](screenshots/1-board.png)
![Protocol detail](screenshots/2-detail.png)
![Filtered view](screenshots/3-filtered.png)

## The model

Instead of inventing a multiple, the model calibrates from the snapshot's
own live-token protocols (TVL ≥ $50M, exchanges excluded): their
market-cap/TVL ratios are what the market already pays per dollar locked.

```
implied = TVL × peer multiple(category) × momentum × endurance × breadth
```

- **Peer multiple** — median mcap/TVL of the category's live-token peers,
  winsorised to [0.005, 1.5] and shrunk toward the global median (0.082)
  with weight n/(n+4), so thin categories borrow strength. Categories with
  no live peer use the global median and are graded low-confidence.
- **Momentum** — `1 + 0.35·tanh(change_7d/25)`: bounded, so one wild week
  cannot hijack a rank.
- **Endurance** — time tracked with no token on record, saturating near
  three years.
- **Breadth** — logarithmic in chain count: distribution surface.

Every factor is printed next to the row it moved, with bear/base/bull
scenarios and an A–D confidence grade that scores the evidence (peer count,
known age, reported momentum, size), never the value. No protocol name is
special-cased anywhere. Live-token protocols are shown separately as the
calibration evidence, never mixed into the ranked board.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input snapshot.json
# then open out/dashboard/index.html — static, no network, no framework
```

Node 22.18+ (erasable TypeScript, zero dependencies). `main.ts` writes
`board.json` (174 rows, each with implied value and a 7-step farm plan),
`data.js`, copies `dashboard/` and `screenshots/`, and writes
`dossier.json` with `buildDossier` from `vendor/makefun-board.ts` (kit copy,
unchanged). In the grader it reads `/input/snapshot.json` and writes
`/output` the same way, deterministically.

## Layout

- `lib/model.ts` — calibration, ranking, confidence, farm-plan generation
- `dashboard/` — the page: scatter sky, filterable/sortable board, detail
  view with factor breakdown and farm checklist, methodology, live set
- `screenshots/` — board, detail and filtered views, real browser renders

“Records no token” is DefiLlama's record, not proof a token does not exist.
Implied value is this board's model claim, not a promise. MIT licensed.
