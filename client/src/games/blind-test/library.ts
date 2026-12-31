import { useSyncExternalStore } from 'react';
import { readTrack } from './tracks.ts';
import type { AnnouncedTrack, TrackInfo } from './tracks.ts';

// The music of the television. The files stay on this computer: they are read from the disk by
// this page, and only their names are sent. The list outlives a game (the next one starts at
// once), but not a reload of the page: a browser forgets the files it was given.

export interface LocalTrack extends TrackInfo {
  file: File;
}

const HEARD_KEY = 'mini-jeux:blind-test-heard';

let tracks: ReadonlyMap<string, LocalTrack> = new Map();
const listeners = new Set<() => void>();

const heard = new Set<string>(
  (() => {
    try {
      const saved: unknown = JSON.parse(window.sessionStorage.getItem(HEARD_KEY) ?? '[]');
      return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  })(),
);

/** Replaces the list by the files of a folder; returns how many tracks were found in it. */
export function openFolder(files: Iterable<File>): number {
  const found: LocalTrack[] = [];
  for (const file of files) {
    const info = readTrack(file.webkitRelativePath || file.name);
    if (info) found.push({ ...info, file });
  }
  found.sort((a, b) => a.category.localeCompare(b.category) || a.work.localeCompare(b.work));
  // Another folder chosen by mistake does not empty the list.
  if (found.length > 0) {
    tracks = new Map(found.map((track) => [track.id, track]));
    for (const listener of listeners) listener();
  }
  return found.length;
}

export function useTracks(): ReadonlyMap<string, LocalTrack> {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => tracks,
  );
}

/** What is sent to the server about each track. */
export const announced = (list: ReadonlyMap<string, LocalTrack>): AnnouncedTrack[] =>
  [...list.values()].map(({ id, category, work, title }) => ({
    id,
    category,
    work,
    title,
    heard: heard.has(id),
  }));

/** Remembered for the evening (this tab): the next game starts with the other tracks. */
export function markHeard(id: string): void {
  heard.add(id);
  try {
    window.sessionStorage.setItem(HEARD_KEY, JSON.stringify([...heard]));
  } catch {
    // Storage unavailable: a track may come back in the next game.
  }
}
