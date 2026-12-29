import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { DataFile } from '../engine/types.ts';

export interface LoadedData {
  /** Parsed value, or null: the game then uses its own default. */
  value: unknown;
  /** Why the file was refused (shown at startup and by content:check). */
  problem: string | null;
}

/** Reads `<contentDir>/<gameId>/<file>`: a missing file is normal, a broken one is reported. */
export function loadDataFile(contentDir: string, gameId: string, data: DataFile): LoadedData {
  const file = path.join(contentDir, gameId, data.file);
  if (!existsSync(file)) return { value: null, problem: null };
  try {
    return { value: data.parse(JSON.parse(readFileSync(file, 'utf8'))), problem: null };
  } catch (error) {
    return { value: null, problem: `${data.file} refusé : ${(error as Error).message}` };
  }
}
