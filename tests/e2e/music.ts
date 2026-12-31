import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** A steady note, as an uncompressed file that any browser plays. */
function note(frequency: number, seconds: number): Buffer {
  const rate = 8_000;
  const samples = rate * seconds;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    wav.writeInt16LE(
      Math.round(9_000 * Math.sin((2 * Math.PI * frequency * i) / rate)),
      44 + i * 2,
    );
  }
  return wav;
}

const MUSIC = {
  'Films/Interstellar - Cornfield Chase.wav': note(330, 20),
  'Animés/Naruto Shippuden - Blue Bird @5.wav': note(440, 20),
  'Films/cover.jpg': Buffer.from('not music'),
};

/** Content folder with the music of the blind test, made for the tests. */
export function musicFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'mini-jeux-e2e-'));
  for (const [path, bytes] of Object.entries(MUSIC)) {
    const file = join(folder, 'blind-test', path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
  return folder;
}
