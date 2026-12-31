import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { probeMp4 } from './mp4.ts';

/** A content item: a video clip, a line of text (a question), or a music file. */
export interface ContentItem {
  /** Stable id derived from the file name: it is what devices remember as "already seen". */
  id: string;
  /** For a music file: its path in the folder, without the extension. */
  title: string;
  /** 0 for a text item or a music file (its length is not read). */
  durationMs: number;
  /** Absolute path, never sent to clients; '' for a text item (nothing to download). */
  file: string;
  size: number;
  /** Type of the file; '' for a text item. */
  mime: string;
}

export interface ContentLibrary {
  gameId: string;
  items: ContentItem[];
  /** Lines that were rejected, with the reason (shown at startup and by content:check). */
  problems: string[];
}

export const MIN_DURATION_MS = 1_000;
export const MAX_DURATION_MS = 30_000;
const FILE_NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]*\.mp4$/iu;

/** Content id from a file name: "Hervé 1.mp4" → "herve-1". */
export function contentIdOf(fileName: string): string {
  return fileName
    .replace(/\.mp4$/i, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export type ContentKind = 'video' | 'text' | 'audio';

const AUDIO_TYPES: Readonly<Record<string, string>> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
};
/** Larger files would take too long to download, and too much memory in the browser. */
export const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

export const MAX_TEXT_LENGTH = 160;

/**
 * Reads `<contentDir>/<gameId>/selection.txt`: one "file | title" line per video, or, for a
 * game of text content, one line of text per item (its title and the source of its id). For a
 * game of music, every audio file of the folder and its subfolders, without any list.
 * Invalid lines are reported and skipped; a missing folder simply means no content.
 */
export function loadContentLibrary(
  contentDir: string,
  gameId: string,
  kind: ContentKind = 'video',
): ContentLibrary {
  const folder = path.join(contentDir, gameId);
  if (kind === 'audio') return loadAudioFolder(folder, gameId);
  const selection = path.join(folder, 'selection.txt');
  const library: ContentLibrary = { gameId, items: [], problems: [] };
  if (!existsSync(selection)) {
    library.problems.push(`${path.relative(process.cwd(), selection)} introuvable`);
    return library;
  }

  const ids = new Set<string>();
  const lines = readFileSync(selection, 'utf8').split(/\r?\n/);
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const problem = (message: string) => library.problems.push(`ligne ${index + 1} : ${message}`);

    if (kind === 'text') {
      if (line.length > MAX_TEXT_LENGTH) return problem(`texte trop long (${MAX_TEXT_LENGTH} caractères max)`);
      const id = contentIdOf(line);
      if (id === '' || ids.has(id)) return problem(`texte en double ou sans lettre « ${line} »`);
      ids.add(id);
      library.items.push({ id, title: line, durationMs: 0, file: '', size: 0, mime: '' });
      return;
    }

    const separator = line.indexOf('|');
    if (separator === -1) return problem('format attendu « fichier | titre »');
    const fileName = line.slice(0, separator).trim();
    const title = line.slice(separator + 1).trim();
    if (!FILE_NAME.test(fileName)) return problem(`nom de fichier refusé « ${fileName} » (un .mp4, sans dossier)`);
    if (title.length === 0 || title.length > 80) return problem('titre vide ou trop long (80 caractères max)');
    const file = path.join(folder, fileName);
    if (!existsSync(file)) return problem(`fichier introuvable « ${fileName} »`);

    const id = contentIdOf(fileName);
    if (id === '' || ids.has(id)) return problem(`nom de fichier en double ou vide « ${fileName} »`);

    let info;
    try {
      info = probeMp4(readFileSync(file));
    } catch (error) {
      return problem(`« ${fileName} » illisible : ${(error as Error).message}`);
    }
    if (!info.codecs.includes('avc1') || !info.codecs.includes('mp4a')) {
      return problem(`« ${fileName} » doit être en H.264 + AAC (trouvé : ${info.codecs.join(', ') || 'aucun'})`);
    }
    if (info.durationMs < MIN_DURATION_MS || info.durationMs > MAX_DURATION_MS) {
      return problem(`« ${fileName} » dure ${(info.durationMs / 1000).toFixed(1)} s (1 à 30 s acceptées)`);
    }
    ids.add(id);
    library.items.push({
      id,
      title,
      durationMs: info.durationMs,
      file,
      size: statSync(file).size,
      mime: 'video/mp4',
    });
  });
  return library;
}

/** The names say what each file is: the game reads them (`<folder>/<file name>`). */
function loadAudioFolder(folder: string, gameId: string): ContentLibrary {
  const library: ContentLibrary = { gameId, items: [], problems: [] };
  if (!existsSync(folder)) {
    library.problems.push(`${path.relative(process.cwd(), folder)} introuvable`);
    return library;
  }
  // Links are not files here: nothing outside the folder can be served.
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    const mime = AUDIO_TYPES[path.extname(entry.name).toLowerCase()];
    // Hidden files too: macOS writes "._Song.mp3" next to the real one.
    if (!entry.isFile() || mime === undefined || entry.name.startsWith('.')) continue;
    const file = path.join(entry.parentPath, entry.name);
    const name = path.relative(folder, file).split(path.sep).join('/').normalize('NFC');
    const { size } = statSync(file);
    if (size === 0 || size > MAX_AUDIO_BYTES) {
      const limit = MAX_AUDIO_BYTES / 1024 / 1024;
      library.problems.push(`« ${name} » : fichier vide ou trop lourd (${limit} Mo max)`);
      continue;
    }
    library.items.push({
      // The devices see this id: it must not give the answer away.
      id: createHash('sha256').update(name).digest('hex').slice(0, 16),
      title: name.slice(0, -path.extname(name).length),
      durationMs: 0,
      file,
      size,
      mime,
    });
  }
  library.items.sort((a, b) => a.title.localeCompare(b.title));
  return library;
}
