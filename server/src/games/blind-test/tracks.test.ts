import { describe, expect, it } from 'vitest';
import { readTrack } from './tracks.ts';

const read = (path: string) => {
  const track = readTrack(path);
  return track && [track.category, track.work, track.title, track.startMs];
};

describe('readTrack', () => {
  it('reads the category, the work and the title', () => {
    expect(read('Films/Interstellar - Cornfield Chase')).toEqual([
      'Films',
      'Interstellar',
      'Cornfield Chase',
      0,
    ]);
    expect(read('Jeux vidéo/Tetris')).toEqual(['Jeux vidéo', 'Tetris', '', 0]);
    // Only " - " separates: names keep their hyphens, and titles their own dashes.
    expect(read('Films/Spider-Man - Main Theme - Reprise')).toEqual([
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
      expect(read(`Animés/${name}`)).toEqual(['Animés', 'Naruto Shippuden', 'Blue Bird', startMs]);
    }
    // An "@" that belongs to the name.
    expect(read('Animés/Idolm@ster - Ready!!')?.slice(1)).toEqual(['Idolm@ster', 'Ready!!', 0]);
  });

  it('removes what download tools and numbered folders add', () => {
    expect(read('Films/03 - Interstellar - Cornfield Chase [dQw4w9WgXcQ]')).toEqual([
      'Films',
      'Interstellar',
      'Cornfield Chase',
      0,
    ]);
    expect(read('Films/Le_Roi_Lion - Hakuna_Matata')?.slice(1, 3)).toEqual([
      'Le Roi Lion',
      'Hakuna Matata',
    ]);
    // Works whose name is a number.
    expect(read('Séries/24 - Main Theme')?.slice(1, 3)).toEqual(['24', 'Main Theme']);
    expect(read('Films/1917 - The Night Window')?.[1]).toBe('1917');
  });

  it('names the category after the folder that holds the files', () => {
    expect(read('Animés/Naruto - Rocks')?.[0]).toBe('Animés');
    expect(read('Animés/Shonen/Naruto - Rocks')?.[0]).toBe('Animés');
    expect(read('Naruto - Rocks')?.[0]).toBe('Musiques');
  });

  it('needs a work', () => {
    for (const path of ['', 'Films/', 'Films/ ', 'Films/@45']) expect(readTrack(path)).toBeNull();
  });
});
