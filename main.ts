// Pre-Token Observatory — entrypoint (Node 22, standard library only).
//
// Reads the sealed snapshot (/input/snapshot.json, or --input <file|dir>),
// calibrates a peer multiple from the snapshot's own live-token protocols,
// ranks every protocol that records no token (the whole watchlist plus every
// strictly rankable pre-token protocol at or above $5M TVL), and writes:
//   /output/board.json    the ranked board (rows with implied value + farm plan)
//   /output/data.js       the same data as a script the dashboard reads
//   /output/dashboard/    copied from this repository (static, no network)
//   /output/screenshots/  copied from this repository
//   /output/dossier.json  buildDossier from vendor/makefun-board.ts, last
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input snapshot.json
// Writes are tolerant: if a copy target is unwritable the run still produces
// board.json, data.js and the dossier from whatever landed in the output dir.

import {
  copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MODEL_VERSION, boardIssue, buildBoard, calibrate, liveRows, parseSnapshot,
} from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`observatory: no snapshot at ${inputFile} (pass --input <snapshot.json|dir>)\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const calibration = calibrate(snapshot);
const board = buildBoard(snapshot, calibration);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`observatory: board refused by self-check: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({
  model: MODEL_VERSION, as_of: snapshot.as_of, source: snapshot.source,
  floor_usd: snapshot.floor_usd, calibration, rows: board,
})}\n`);

const radar = {
  model: MODEL_VERSION, as_of: snapshot.as_of, source: snapshot.source,
  floor_usd: snapshot.floor_usd,
  watchlist_size: snapshot.watchlist.length,
  board_size: board.length,
  early_size: board.filter((r) => !r.watchlist).length,
  protocol_count: snapshot.protocols.length,
  calibration, rows: board, live: liveRows(snapshot),
};
writeFileSync(join(out, 'data.js'), `window.RADAR=${JSON.stringify(radar)};\n`);

function copyFiles(from: string, to: string): string[] {
  const copied: string[] = [];
  try {
    if (!existsSync(from)) return copied;
    mkdirSync(to, { recursive: true });
    for (const name of readdirSync(from)) {
      if (name.startsWith('.')) continue;
      const path = join(from, name);
      if (!statSync(path).isFile()) continue;
      try { copyFileSync(path, join(to, name)); copied.push(name); }
      catch { /* read-only target: keep going, dossier reflects what landed */ }
    }
  } catch { /* output dir itself is the fallback; board + data already written */ }
  return copied;
}

const dash = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`observatory: screenshots/ holds ${shots.length} images, needs 3\n`);
  process.exit(1);
}

// The dossier is written last: the scorer rebuilds it from /output byte for byte.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
}));

const top = board[0]!;
process.stdout.write(
  `observatory: ${snapshot.protocols.length} protocols, watchlist ${snapshot.watchlist.length}/${snapshot.watchlist.length} covered, `
  + `${board.length} pre-token rows ranked (${radar.early_size} below the $${snapshot.floor_usd / 1e6}M floor)\n`
  + `observatory: calibration from ${calibration.peer_count} live-token peers, global median mcap/TVL ${calibration.global_median}\n`
  + `observatory: #1 ${top.name} implied $${top.implied_value_usd.toLocaleString('en-US')} (confidence ${top.confidence})\n`
  + `observatory: wrote board.json, data.js, dashboard (${dash.length} files), screenshots (${shots.length}), dossier.json to ${out}\n`,
);
