// BotArena entry program (Node 22, standard library only).
//
// The app itself is the static site under game/ (index.html plus plain
// classic scripts and one stylesheet — no build step, no network). This
// program hands it in: it copies game/ and screenshots/ from beside this
// file into the output directory (MAKEFUN_OUTPUT_DIR, else /output) and
// writes dossier.json there with the vendored make.fun library.
//
// Output-directory care: the output directory may be a mount owned by
// another user, so this program never removes or chmods the directory
// itself. It only clears and rewrites the contents inside it, which works
// both locally and as an unprivileged user on a world-writable mount.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Create the output directory if needed (a no-op when it already exists,
// e.g. a prepared mount), then clear only what is inside it so a rerun
// cannot leave stale files from a previous entry shape behind.
mkdirSync(out, { recursive: true });
for (const entry of readdirSync(out)) {
  rmSync(join(out, entry), { recursive: true, force: true });
}

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// Caps the scorer applies: dossier text budget, at most 4 screenshots of
// at most 256 KiB each, and the game-tree limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const dossier = buildDossier(out, caps);
writeFileSync(join(out, 'dossier.json'), dossier);
const shots = existsSync(join(out, 'screenshots'))
  ? readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.')).sort()
  : [];
console.log(
  'BotArena: wrote game/, screenshots/ (' + shots.join(', ') + ') and dossier.json (' +
  dossier.length + ' bytes) to ' + out,
);
