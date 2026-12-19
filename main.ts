/**
 * Aurora Flightlines — make.fun program/v1 entry point.
 *
 * Copies the playable game (game/) and the rendered screenshots
 * (screenshots/) into the output directory, then writes dossier.json
 * there with buildDossier from the vendored make.fun library
 * (vendor/makefun-game.ts, the kit's copy unchanged). The output
 * directory is $MAKEFUN_OUTPUT_DIR when set, else /output; outside
 * the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
 *   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
 *
 * The output directory itself is never deleted — only its contents
 * are cleared — and every written file is normalised to mode 0644
 * (directories 0755) with a fixed timestamp, so two runs produce
 * byte-identical output. Standard library only; runs under Node's
 * built-in type stripping (node main.ts).
 */
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const root: string = dirname(fileURLToPath(import.meta.url));
const out: string = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const FIXED_TIME = new Date('2026-01-01T00:00:00Z');

/* The scorer's own caps: only text_max_bytes shapes the dossier
   bytes; the others refuse an entry the scorer would refuse (more
   than 4 screenshots or one over 256 KiB; more than 993 entries in
   game/, 48 MiB of game files, or a game/ path over 1000 bytes). */
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function normalise(path: string): void {
  const st = statSync(path);
  if (st.isDirectory()) {
    for (const name of readdirSync(path).sort()) normalise(join(path, name));
    chmodSync(path, 0o755);
  } else {
    chmodSync(path, 0o644);
  }
  utimesSync(path, FIXED_TIME, FIXED_TIME);
}

mkdirSync(out, { recursive: true });
for (const name of readdirSync(out)) {
  rmSync(join(out, name), { recursive: true, force: true });
}
cpSync(join(root, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(root, 'screenshots'))) {
  cpSync(join(root, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('main.ts: no dossier.json written: ' + err.message);
  process.exitCode = 1;
}

for (const name of readdirSync(out).sort()) normalise(join(out, name));

console.log('Aurora Flightlines bundle written to ' + out);
