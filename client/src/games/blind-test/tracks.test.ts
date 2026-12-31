import { describe, expect, it } from 'vitest';
import { blindTestContract } from '@mini-jeux/shared/games/blind-test';
import { MAX_TRACKS } from '@mini-jeux/shared/games/blind-test-data';
import { readTrack, toMessages } from './tracks.ts';

const read = (path: string) => {
  const track = readTrack(path);
  return track && [track.category, track.work, track.title, track.startMs];
};

describe('readTrack', () => {
  it('reads the category, the work and the title', () => {
    expect(read('Blind test/Films/Interstellar - Cornfield Chase.mp3')).toEqual([
      'Films',
      'Interstellar',
      'Cornfield Chase',
      0,
    ]);
    expect(read('Blind test/Jeux vidéo/Tetris.ogg')).toEqual(['Jeux vidéo', 'Tetris', '', 0]);
    // Only " - " separates: names keep their hyphens, and titles their own dashes.
    expect(read('BT/Films/Spider-Man - Main Theme - Reprise.m4a')).toEqual([
      'Films',
      'Spider-Man',
      'Main Theme - Reprise',
      0,
    ]);
  });

  it('reads where the extract starts', () => {
    for (const [name, startMs] of [
      ['Naruto Shippuden - Blue Bird @45', 45_000],
      ['Naruto Shippuden - Blue Bird @45s', 45_000],
      ['Naruto Shippuden - Blue Bird @1m20', 80_000],
      ['Naruto Shippuden - Blue Bird @1:20', 80_000],
      ['Naruto Shippuden - Blue Bird @2m', 120_000],
      ['Naruto Shippuden - Blue Bird@ 75', 75_000],
    ] as const) {
      expect(read(`BT/Animés/${name}.mp3`)).toEqual([
        'Animés',
        'Naruto Shippuden',
        'Blue Bird',
        startMs,
      ]);
    }
    // An "@" that belongs to the name.
    expect(read('BT/Animés/Idolm@ster - Ready!!.mp3')?.slice(1)).toEqual([
      'Idolm@ster',
      'Ready!!',
      0,
    ]);
  });

  it('removes what download tools and numbered folders add', () => {
    expect(read('BT/Films/03 - Interstellar - Cornfield Chase [dQw4w9WgXcQ].opus')).toEqual([
      'Films',
      'Interstellar',
      'Cornfield Chase',
      0,
    ]);
    expect(read('BT/Films/Le_Roi_Lion - Hakuna_Matata.mp3')?.slice(1, 3)).toEqual([
      'Le Roi Lion',
      'Hakuna Matata',
    ]);
    // Works whose name is a number.
    expect(read('BT/Séries/24 - Main Theme.mp3')?.slice(1, 3)).toEqual(['24', 'Main Theme']);
    expect(read('BT/Films/1917 - The Night Window.mp3')?.[1]).toBe('1917');
  });

  it('names the category after the folder that holds the files', () => {
    expect(read('Animés/Naruto - Rocks.mp3')?.[0]).toBe('Animés');
    expect(read('BT/Animés/Shonen/Naruto - Rocks.mp3')?.[0]).toBe('Animés');
    expect(read('Naruto - Rocks.mp3')?.[0]).toBe('Musiques');
  });

  it('ignores what is not music', () => {
    for (const path of [
      'BT/Films/cover.jpg',
      'BT/Films/._Song.mp3',
      'BT/.DS_Store',
      '',
      'a/ .mp3',
    ]) {
      expect(readTrack(path)).toBeNull();
    }
  });

  it('gives each file its own id, the same whatever the name of the main folder', () => {
    const id = readTrack('Blind test/Films/Alien - Theme.mp3')!.id;
    expect(id).toMatch(/^[a-z0-9]{1,16}$/);
    expect(readTrack('Copie/Films/Alien - Theme.mp3')!.id).toBe(id);
    expect(readTrack('Blind test/Jeux/Alien - Theme.mp3')!.id).not.toBe(id);
  });
});

describe('toMessages', () => {
  const list = (count: number, text: string) =>
    Array.from({ length: count }, (_, i) => ({
      id: `t${i}`,
      category: text.slice(0, 40),
      work: text,
      title: text,
      heard: false,
    }));

  it('only makes messages that the server accepts, even with the longest names', () => {
    const payload = blindTestContract.actions.tracks.payload;
    for (const text of ['a'.repeat(100), '進'.repeat(100), 'Zelda']) {
      const messages = toMessages(list(300, text));
      expect(messages.flatMap((message) => message.tracks)).toHaveLength(300);
      expect(messages.map((message) => message.first)).toEqual(messages.map((_, i) => i === 0));
      for (const message of messages) {
        expect(payload.safeParse(message).success).toBe(true);
        expect(new TextEncoder().encode(JSON.stringify(message)).length).toBeLessThan(15_000);
      }
    }
  });

  it('keeps to the maximum of the game, and says when a folder is empty', () => {
    const all = toMessages(list(MAX_TRACKS + 50, 'Zelda')).flatMap((message) => message.tracks);
    expect(all).toHaveLength(MAX_TRACKS);
    expect(toMessages([])).toEqual([{ first: true, tracks: [] }]);
  });
});
