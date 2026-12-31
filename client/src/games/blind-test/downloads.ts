import type { MediaRef } from '@mini-jeux/shared';
import { ApiError } from '../../core/session/errors.ts';

// The music of the television: the current track, and the next one so that nobody waits for it.
// Whole files are kept in memory: once a track is there, the network can no longer cut it.

type FetchMedia = (ref: MediaRef) => Promise<Blob>;

const RETRY_MS = 1_500;
const ATTEMPTS = 8;

const files = new Map<string, Promise<Blob | null>>();

/** The file of a track, downloaded once. Null when the server cannot give it. */
export function trackFile(id: string, fetchMedia: FetchMedia): Promise<Blob | null> {
  const known = files.get(id);
  if (known) return known;
  const file = download(id, fetchMedia);
  files.set(id, file);
  // Not remembered: it is asked for again if the track comes back.
  void file.then((blob) => {
    if (blob === null && files.get(id) === file) files.delete(id);
  });
  return file;
}

/** Lets go of the other tracks. */
export function keepOnly(ids: readonly (string | null)[]): void {
  for (const id of files.keys()) if (!ids.includes(id)) files.delete(id);
}

async function download(id: string, fetchMedia: FetchMedia): Promise<Blob | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchMedia({ kind: 'content', gameId: 'blind-test', id });
    } catch (error) {
      // Anything but a clear refusal: a connection cut on the way, worth another try.
      const refused = error instanceof ApiError && error.code !== 'NETWORK';
      if (refused || attempt === ATTEMPTS) return null;
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    if (!files.has(id)) return null;
  }
}
