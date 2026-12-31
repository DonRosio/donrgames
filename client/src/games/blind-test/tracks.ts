import {
  CATEGORY_MAX_LENGTH,
  MAX_TRACKS,
  TEXT_MAX_LENGTH,
  TRACKS_PER_MESSAGE,
} from '@mini-jeux/shared/games/blind-test-data';

/** What the path of a music file says about it. */
export interface TrackInfo {
  /** Stable: the same file has the same id when the folder is chosen again. */
  id: string;
  category: string;
  work: string;
  title: string;
  /** Where the extract starts ("@45" or "@1m20" at the end of the name). */
  startMs: number;
}

const AUDIO = /\.(mp3|m4a|aac|ogg|oga|opus|flac|wav|webm)$/i;
const START = /\s*@\s*(?:(\d{1,3})\s*(?:m|min|:|')\s*)?(\d{1,4})?\s*s?\s*$/i;

/** 64-bit FNV-1a, in base 36: short, and far enough from any collision here. */
function hash(text: string): string {
  let value = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) {
    value = BigInt.asUintN(64, (value ^ BigInt(byte)) * 0x100000001b3n);
  }
  return value.toString(36);
}

const clean = (text: string, max: number) =>
  [...text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();

/**
 * "Animés/Naruto Shippuden - Blue Bird @45.mp3": the folder is the category, what comes before
 * " - " is the work to find, what comes after is the title (optional). `path` starts with the
 * folder that was chosen. Null for a file that is not music.
 */
export function readTrack(path: string): TrackInfo | null {
  const parts = path.split('/').filter((part) => part !== '');
  const file = parts.pop();
  // Hidden files too: macOS writes "._Song.mp3" next to the real one.
  if (file === undefined || file.startsWith('.') || !AUDIO.test(file)) return null;

  let name = file.replace(AUDIO, '');
  let startMs = 0;
  const start = START.exec(name);
  if (start && (start[1] !== undefined || start[2] !== undefined)) {
    startMs = (Number(start[1] ?? 0) * 60 + Number(start[2] ?? 0)) * 1000;
    name = name.slice(0, start.index);
  }
  // Left by the usual download tools: "… [dQw4w9WgXcQ]".
  name = name.replace(/\s*\[[\w-]{11}\]\s*$/, '');
  // "03 - Interstellar - Cornfield Chase", but not "24 - Main Theme".
  const numbered = /^\d{1,3}\s*[-.)]\s+(.+)$/.exec(name);
  if (numbered && / [-–] /.test(numbered[1]!)) name = numbered[1]!;

  const [work = '', ...rest] = name.split(/\s+[-–]\s+/);
  const info = {
    work: clean(work, TEXT_MAX_LENGTH),
    title: clean(rest.join(' - '), TEXT_MAX_LENGTH),
  };
  if (info.work === '') return null;
  // The first folder under the one chosen, or the one chosen when it holds the files itself.
  const folder = clean(parts[1] ?? parts[0] ?? '', CATEGORY_MAX_LENGTH);
  return {
    id: hash([...parts.slice(1), file].join('/')),
    category: folder === '' ? 'Musiques' : folder,
    ...info,
    startMs,
  };
}

/** What the server needs to know: neither the file nor where it starts. */
export interface AnnouncedTrack {
  id: string;
  category: string;
  work: string;
  title: string;
  heard: boolean;
}

/** A socket message is limited to 16 KB; the rest of the envelope is small. */
const MESSAGE_BYTES = 12_000;

/** Cuts the list into messages that the server accepts. */
export function toMessages(
  tracks: readonly AnnouncedTrack[],
): { first: boolean; tracks: AnnouncedTrack[] }[] {
  const encoder = new TextEncoder();
  const messages: { first: boolean; tracks: AnnouncedTrack[] }[] = [{ first: true, tracks: [] }];
  let bytes = 0;
  for (const track of tracks.slice(0, MAX_TRACKS)) {
    const size = encoder.encode(JSON.stringify(track)).length + 1;
    const last = messages.at(-1)!;
    if (last.tracks.length === TRACKS_PER_MESSAGE || bytes + size > MESSAGE_BYTES) {
      messages.push({ first: false, tracks: [track] });
      bytes = size;
    } else {
      last.tracks.push(track);
      bytes += size;
    }
  }
  return messages;
}
