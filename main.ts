import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const MAX_TEXT_BYTES = 163840;
const MAX_SCREENSHOTS = 4;
const MAX_SCREENSHOT_BYTES = 262144;
const MAX_GAME_FILES = 993;
const MAX_GAME_BYTES = 50331648;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname;
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || '/output';

interface CopyStats {
  files: number;
  bytes: number;
}

function copyGameDir(srcDir: string, dstDir: string, stats: CopyStats): void {
  if (!fs.existsSync(srcDir)) {
    throw new Error(`Missing required game directory: ${srcDir}`);
  }
  fs.mkdirSync(dstDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyGameDir(srcPath, dstPath, stats);
    } else if (entry.isFile()) {
      const st = fs.statSync(srcPath);
      if (stats.files + 1 > MAX_GAME_FILES) {
        throw new Error(`Game file limit exceeded (max ${MAX_GAME_FILES})`);
      }
      if (stats.bytes + st.size > MAX_GAME_BYTES) {
        throw new Error(`Game byte limit exceeded (max ${MAX_GAME_BYTES} bytes)`);
      }
      fs.copyFileSync(srcPath, dstPath);
      stats.files += 1;
      stats.bytes += st.size;
    }
  }
}

function copyScreenshotsDir(srcDir: string, dstDir: string): string[] {
  const copied: string[] = [];
  if (!fs.existsSync(srcDir)) return copied;

  fs.mkdirSync(dstDir, { recursive: true });
  const entries = fs
    .readdirSync(srcDir, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.(png|jpg|jpeg)$/i.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (copied.length >= MAX_SCREENSHOTS) break;
    const srcPath = path.join(srcDir, entry.name);
    const st = fs.statSync(srcPath);
    if (st.size > MAX_SCREENSHOT_BYTES) {
      throw new Error(
        `Screenshot ${entry.name} exceeds max size (${st.size} > ${MAX_SCREENSHOT_BYTES} bytes)`
      );
    }
    const dstPath = path.join(dstDir, entry.name);
    fs.copyFileSync(srcPath, dstPath);
    copied.push(entry.name);
  }
  return copied;
}

function main(): void {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const gameSrc = path.join(ROOT_DIR, 'game');
  const gameDst = path.join(OUTPUT_DIR, 'game');
  const gameStats: CopyStats = { files: 0, bytes: 0 };
  copyGameDir(gameSrc, gameDst, gameStats);

  const shotsSrc = path.join(ROOT_DIR, 'screenshots');
  const shotsDst = path.join(OUTPUT_DIR, 'screenshots');
  const copiedShots = copyScreenshotsDir(shotsSrc, shotsDst);

  const dossierPath = path.join(OUTPUT_DIR, 'dossier.json');
  const dossier = buildDossier(OUTPUT_DIR, {
    text_max_bytes: MAX_TEXT_BYTES,
    screenshots: {
      max: MAX_SCREENSHOTS,
      max_bytes: MAX_SCREENSHOT_BYTES,
    },
    game_max_files: MAX_GAME_FILES,
    game_max_bytes: MAX_GAME_BYTES,
  });
  fs.writeFileSync(dossierPath, dossier);

  console.log(
    `Atlas of Wings packaged -> ${OUTPUT_DIR} (game: ${gameStats.files} files / ${gameStats.bytes} bytes, screenshots: ${copiedShots.length})`
  );
}

try {
  main();
} catch (err) {
  console.error(err);
  process.exit(1);
}
