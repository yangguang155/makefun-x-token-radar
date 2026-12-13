// Pre-Token Observatory — the valuation model.
//
// Idea: do not invent a multiple. The snapshot itself contains protocols whose
// token already trades, so their market-cap / TVL ratios are the market's own
// answer to "what is a protocol like this worth per dollar locked?". For each
// category we take the median ratio of its live-token peers (TVL >= $50M,
// ratios winsorised to [0.005, 1.5] so one outlier cannot set the price) and
// shrink it toward the global median with weight n/(n+4): a category with two
// peers mostly borrows the global answer, a category with many peers mostly
// speaks for itself. Categories with no live peer use the global median and
// are graded low-confidence for exactly that reason.
//
//   implied = TVL x peer_multiple(category) x momentum x endurance x breadth
//
//   momentum  = 1 + 0.35 * tanh(change_7d / 25)      (bounded, null -> 1)
//   endurance = 0.72 + 0.28 * (1 - exp(-age/540))    (unknown age -> 0.86)
//   breadth   = 1 + 0.04 * log2(chains), capped 1.16 (distribution surface)
//
// Every factor is printed on the dashboard next to the row it moved, so a
// reader can recompute any rank by hand. No protocol name is special-cased.

export interface SnapshotProtocol {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot {
  as_of: string; source: string; floor_usd: number;
  protocols: SnapshotProtocol[]; watchlist: string[];
}

export const MODEL_VERSION = 'observatory-1';
const DAY_MS = 86_400_000;
const PEER_FLOOR = 50_000_000;

// Categories that are a wrapped / staked / bridged product of a token that
// already trades, or an exchange balance sheet: never ranked as pre-token.
const PRODUCT_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking',
  'Liquid Restaking', 'Restaked BTC', 'CEX', 'Stablecoin Wrapper',
  'Anchor BTC', 'Decentralized BTC',
]);
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const PRODUCT_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

export function recordsNoToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}
/** A protocol the board may rank beyond the watchlist: records no token and
 *  is not a wrapped/staked/bridged product or a versioned pool of another. */
export function isRankable(p: SnapshotProtocol): boolean {
  return recordsNoToken(p)
    && !(p.category !== null && PRODUCT_CATEGORIES.has(p.category))
    && !VERSIONED.test(p.name) && !PRODUCT_WORD.test(p.name)
    && !EXCHANGE_PREFIX.test(p.name);
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`), b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const round4 = (x: number): number => Math.round(x * 1e4) / 1e4;

export interface PeerStat {
  category: string; peers: number; median_ratio: number | null;
  multiple: number; // shrunk toward the global median
}
export interface Calibration {
  global_median: number; peer_count: number; by_category: PeerStat[];
}

/** Market calibration from the snapshot's own live-token protocols. */
export function calibrate(snapshot: Snapshot): Calibration {
  const peers = snapshot.protocols.filter((p) =>
    !recordsNoToken(p) && p.mcap_usd !== null && p.mcap_usd > 0
    && p.tvl_usd >= PEER_FLOOR && p.category !== 'CEX');
  const ratio = (p: SnapshotProtocol): number =>
    clamp(p.mcap_usd! / p.tvl_usd, 0.005, 1.5);
  const globalMedian = peers.length ? median(peers.map(ratio)) : 0.1;
  const groups = new Map<string, number[]>();
  for (const p of peers) {
    const key = p.category ?? 'Uncategorised';
    groups.set(key, [...(groups.get(key) ?? []), ratio(p)]);
  }
  const byCategory: PeerStat[] = [...groups.entries()].map(([category, rs]) => {
    const med = median(rs), w = rs.length / (rs.length + 4);
    return {
      category, peers: rs.length, median_ratio: round4(med),
      multiple: round4(w * med + (1 - w) * globalMedian),
    };
  }).sort((a, b) => b.peers - a.peers || (a.category < b.category ? -1 : 1));
  return { global_median: round4(globalMedian), peer_count: peers.length, by_category: byCategory };
}

export interface Factors {
  peer_multiple: number; peer_count: number; momentum: number;
  endurance: number; breadth: number; age_days: number | null;
}
export function factorsFor(p: SnapshotProtocol, asOf: string, cal: Calibration): Factors {
  const stat = cal.by_category.find((s) => s.category === (p.category ?? 'Uncategorised'));
  const age = ageDays(asOf, p.listed_at);
  return {
    peer_multiple: stat ? stat.multiple : cal.global_median,
    peer_count: stat ? stat.peers : 0,
    momentum: round4(p.change_7d === null ? 1 : 1 + 0.35 * Math.tanh(p.change_7d / 25)),
    endurance: round4(age === null ? 0.86 : 0.72 + 0.28 * (1 - Math.exp(-age / 540))),
    breadth: round4(1 + 0.04 * Math.min(4, Math.log2(Math.max(1, p.chains.length)))),
    age_days: age,
  };
}
export function impliedValue(p: SnapshotProtocol, f: Factors): number {
  return Math.max(1, Math.round(p.tvl_usd * f.peer_multiple * f.momentum * f.endurance * f.breadth));
}

/** Confidence in the estimate, from evidence quality — never from the value. */
export function confidence(p: SnapshotProtocol, f: Factors): 'A' | 'B' | 'C' | 'D' {
  let score = 0;
  if (f.peer_count >= 4) score += 2; else if (f.peer_count >= 1) score += 1;
  if (f.age_days !== null && f.age_days >= 365) score += 1;
  if (p.change_7d !== null) score += 1;
  if (p.tvl_usd >= 500_000_000) score += 1;
  return score >= 4 ? 'A' : score === 3 ? 'B' : score === 2 ? 'C' : 'D';
}

// ---- Farm plans -----------------------------------------------------------
// Derived from the protocol's own record: category picks the core action,
// TVL picks the capital tier, the first chain names where, age picks the
// holding window. Every step states a cost and a time.

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 2_000_000_000) return 500;
  if (p.tvl_usd >= 500_000_000) return 300;
  if (p.tvl_usd >= 100_000_000) return 200;
  if (p.tvl_usd >= 50_000_000) return 120;
  return 60;
}
function coreAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase(), n = p.name;
  if (c.includes('curator') || c.includes('allocator'))
    return `Deposit $${capital} of USDC into a ${n} vault on ${chain} — pick the vault with the longest track record, not the highest quoted yield, and keep the vault shares in the farming wallet.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Supply $${capital} of USDC to ${n} on ${chain}, then borrow a small amount against it and repay within the week, so the wallet shows both sides of the market.`;
  if (c.includes('dex') || c.includes('liquidity') || c.includes('farm'))
    return `Provide $${capital} of liquidity to ${n}'s deepest stablecoin pool on ${chain} (stable pairs keep impermanent loss near zero) and leave the LP position untouched between weekly top-ups.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis') || c.includes('interest rate'))
    return `Deposit $${capital} of USDC as margin on ${n}, open one small delta-neutral hedge, and close it after a few days; repeat monthly so volume accrues without directional risk.`;
  if (c.includes('rwa'))
    return `Mint or buy $${capital} of ${n}'s yield-bearing asset on ${chain} through its own app and hold it in the farming wallet; check the issuer and redemption terms before sizing up.`;
  if (c.includes('stable'))
    return `Mint $${capital} of ${n}'s stable asset on ${chain} and put it to work in its own savings or liquidity module rather than leaving it idle in the wallet.`;
  if (c.includes('yield'))
    return `Deposit $${capital} into ${n}'s main yield vault on ${chain} and auto-compound; prefer the vault whose underlying assets you can name.`;
  if (c.includes('prediction'))
    return `Fund $${capital} on ${n} and take small positions in several liquid markets instead of one large bet, so activity is spread across weeks.`;
  if (c.includes('chain'))
    return `Bridge $${capital} to ${n}, make a swap and a small deposit in two different apps on the chain, and keep a balance there — chain-level rewards usually count breadth of use.`;
  if (c.includes('insurance'))
    return `Buy $${capital} of cover from ${n} on ${chain} for a position you actually hold, and keep the policy active through its full term.`;
  if (c.includes('payment') || c.includes('card'))
    return `Load $${capital} into ${n} and make several small real payments over the month; payment products reward genuine usage, not parked balances.`;
  if (c.includes('restak') || c.includes('staking'))
    return `Stake $${capital} of the staking asset through ${n} on ${chain} and keep the receipt token; note the unbonding period before you commit.`;
  return `Deposit $${capital} of USDC into ${n} on ${chain} through its official app and keep the position open; if it offers points, quests or a testnet, complete them from the same wallet.`;
}
function riskNote(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('curator') || c.includes('allocator'))
    return `Curator risk is the real risk here: your money follows ${p.name}'s allocation choices, so read which markets the vault lends into and set a calendar reminder to re-check monthly.`;
  if (c.includes('rwa'))
    return `RWA risk is issuer and redemption risk, not code risk: confirm who holds the underlying assets for ${p.name} and how long a redemption actually takes before adding more.`;
  if (c.includes('derivative') || c.includes('basis'))
    return `Keep leverage at or near 1x on ${p.name}: the farm is the activity record, and a liquidation wipes out both the capital and the history you were building.`;
  if (c.includes('stable') || c.includes('cdp'))
    return `Watch the peg and the collateral mix behind ${p.name}; if the stable asset trades more than 1% off peg for a day, exit first and ask questions later.`;
  return `Size this as money you can afford to leave locked: ${p.name} has no token on record, which also means no tokenholder protections, so the position must justify itself even if no launch ever happens.`;
}

export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = p.chains[0] ?? 'its main chain';
  const capital = capitalFor(p);
  const hold = age === null ? 45 : age < 180 ? 60 : age < 365 ? 45 : 30;
  const gas = chain === 'Ethereum' ? '$6–15' : '$0.10–2';
  const steps = [
    `Create a dedicated farming wallet, fund it on ${chain} with the farm capital plus gas, and store the seed phrase offline. Cost: ${gas} of gas to fund. Time: 10 minutes.`,
    `${coreAction(p, capital, chain)} Cost: $${capital} of capital plus ${gas} of gas. Time: 15 minutes to set up.`,
    `Return weekly for one small qualifying action — a top-up, a swap, a borrow-and-repay or a vote — from the same wallet, so the activity record spans many snapshots instead of one day. Cost: ${gas} of gas a week. Time: 10 minutes a week.`,
    `Hold the position at least ${hold} days and keep at least half the capital in place the whole time; snapshot-based distributions reward duration and consistency over a single large deposit. Cost: the $${capital} stays committed. Time: ${hold} days.`,
    `${riskNote(p)} Cost: nothing but attention. Time: 10 minutes to read, 5 minutes a month to re-check.`,
    `If a token or points claim appears, claim only from the link ${p.name} publishes on its own site or docs, verify the contract address twice, and never pay a fee or sign an unlimited approval to claim. Cost: gas only, never a claim fee. Time: 10 minutes.`,
    `Log the wallet, dates, amounts and transaction hashes in a farm journal, and review the position against this board monthly; unwind if TVL falls by half or the team goes silent. Cost: nothing. Time: 5 minutes a month.`,
  ];
  return steps.map((s) => (s.length > 600 ? `${s.slice(0, 596)}...` : s));
}

// ---- Board ----------------------------------------------------------------

export interface BoardRow {
  rank: number; slug: string; name: string; category: string | null;
  chains: string[]; tvl_usd: number; change_7d: number | null;
  listed_at: string | null; age_days: number | null;
  token_status: 'records-no-token'; watchlist: boolean;
  implied_value_usd: number; confidence: string;
  model: Factors & { version: string };
  scenarios: { bear_usd: number; base_usd: number; bull_usd: number };
  farm_steps: string[];
}

export function buildBoard(snapshot: Snapshot, cal: Calibration): BoardRow[] {
  const watch = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const p of snapshot.protocols) {
    // The watchlist is covered whole, even a wrapper-like row the house kept.
    // Beyond it, only strictly rankable pre-token protocols *below* the floor
    // join: a large protocol the watchlist left out was left out for a reason
    // the snapshot does not carry (a parent protocol on DefiLlama's record),
    // and ranking it would double-count its parent's TVL.
    if (watch.has(p.slug) || (isRankable(p) && p.tvl_usd < snapshot.floor_usd)) {
      chosen.set(p.slug, p);
    }
  }
  const scored = [...chosen.values()].map((p) => {
    const f = factorsFor(p, snapshot.as_of, cal);
    return { p, f, implied: impliedValue(p, f) };
  }).sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : 1));
  return scored.map(({ p, f, implied }, i) => ({
    rank: i + 1, slug: p.slug, name: p.name, category: p.category,
    chains: p.chains, tvl_usd: p.tvl_usd, change_7d: p.change_7d,
    listed_at: p.listed_at, age_days: f.age_days,
    token_status: 'records-no-token', watchlist: watch.has(p.slug),
    implied_value_usd: implied, confidence: confidence(p, f),
    model: { ...f, version: MODEL_VERSION },
    scenarios: {
      bear_usd: Math.round(implied * 0.4), base_usd: implied,
      bull_usd: Math.round(implied * 2.2),
    },
    farm_steps: farmSteps(p, f.age_days),
  }));
}

export interface LiveRow {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; mcap_usd: number | null; ratio: number | null; symbol: string | null;
}
/** Live-token protocols, shown apart as the calibration evidence. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !recordsNoToken(p) && p.category !== 'CEX' && p.tvl_usd >= PEER_FLOOR)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, 30)
    .map((p) => ({
      slug: p.slug, name: p.name, category: p.category, chains: p.chains,
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, symbol: p.symbol,
      ratio: p.mcap_usd ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Record<string, unknown>;
  if (typeof raw.as_of !== 'string' || !Array.isArray(raw.protocols)
    || !Array.isArray(raw.watchlist) || typeof raw.floor_usd !== 'number') {
    throw new Error('snapshot.json is not the sealed shape');
  }
  const protocols = (raw.protocols as Record<string, unknown>[]).map((p) => ({
    slug: String(p.slug), name: String(p.name),
    category: typeof p.category === 'string' ? p.category : null,
    chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
    tvl_usd: Number(p.tvl_usd),
    change_7d: typeof p.change_7d === 'number' ? p.change_7d : null,
    mcap_usd: typeof p.mcap_usd === 'number' ? p.mcap_usd : null,
    listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
    gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
    symbol: typeof p.symbol === 'string' ? p.symbol : null,
  }));
  return {
    as_of: raw.as_of, source: String(raw.source ?? ''),
    floor_usd: raw.floor_usd, protocols,
    watchlist: raw.watchlist.filter((s): s is string => typeof s === 'string'),
  };
}

/** Self-check mirroring the gate: coverage, ranks, order, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length) return `board misses watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `board has ${board.length} rows, needs at least 100`;
  for (let i = 0; i < board.length; i++) {
    const r = board[i]!;
    if (r.rank !== i + 1) return `rank ${i + 1} is ${r.rank}`;
    if (i > 0 && r.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} implied value`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} farm step count`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} farm step length ${s.length}`;
  }
  return null;
}
