import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../core/session/errors.ts';
import { keepOnly, trackFile } from './downloads.ts';

const blob = new Blob(['music']);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  keepOnly([]);
  vi.useRealTimers();
});

describe('trackFile', () => {
  it('downloads a track once, until it is let go', async () => {
    const fetchMedia = vi.fn(async () => blob);
    expect(await trackFile('a', fetchMedia)).toBe(blob);
    expect(await trackFile('a', fetchMedia)).toBe(blob);
    expect(fetchMedia).toHaveBeenCalledTimes(1);
    expect(fetchMedia).toHaveBeenCalledWith({ kind: 'content', gameId: 'blind-test', id: 'a' });
    keepOnly(['b', null]);
    await trackFile('a', fetchMedia);
    expect(fetchMedia).toHaveBeenCalledTimes(2);
  });

  it('tries again after a cut, and gives up in the end', async () => {
    const cut = vi
      .fn<() => Promise<Blob>>()
      .mockRejectedValueOnce(new ApiError('NETWORK'))
      .mockRejectedValueOnce(new TypeError('body cut'))
      .mockResolvedValue(blob);
    const file = trackFile('a', cut);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await file).toBe(blob);

    const down = vi.fn(async () => Promise.reject(new ApiError('NETWORK')));
    const never = trackFile('b', down);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await never).toBeNull();
    expect(down).toHaveBeenCalledTimes(8);
  });

  it('does not insist when the server refuses, but asks again if the track comes back', async () => {
    const refused = vi.fn(async () => Promise.reject(new ApiError('NOT_FOUND')));
    expect(await trackFile('a', refused)).toBeNull();
    expect(refused).toHaveBeenCalledTimes(1);
    expect(await trackFile('a', async () => blob)).toBe(blob);
  });

  it('stops trying for a track that is no longer wanted', async () => {
    const down = vi.fn(async () => Promise.reject(new ApiError('NETWORK')));
    const file = trackFile('a', down);
    await vi.advanceTimersByTimeAsync(100);
    keepOnly([]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await file).toBeNull();
    expect(down).toHaveBeenCalledTimes(1);
  });
});
