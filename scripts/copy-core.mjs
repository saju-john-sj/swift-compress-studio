// Copies the ffmpeg.wasm core into public/ so the app serves it itself.
// Nothing is fetched from a CDN at runtime.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const coreDir = join(process.cwd(), 'node_modules', '@ffmpeg', 'core', 'dist', 'esm');
const target = join(process.cwd(), 'public', 'ffmpeg');

mkdirSync(target, { recursive: true });
for (const file of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) {
  const to = join(target, file);
  if (!existsSync(to)) cpSync(join(coreDir, file), to);
}
console.log('ffmpeg core ready in public/ffmpeg');
