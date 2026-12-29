import { createHash, timingSafeEqual } from 'node:crypto';
import { DomainError } from './errors.ts';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Passwords of the locked games. The comparison takes the same time whatever the guess. */
export class GameLocks {
  readonly #digests: ReadonlyMap<string, Buffer>;

  constructor(passwords: ReadonlyMap<string, string>, lockedGames: Iterable<string>) {
    const locked = new Set(lockedGames);
    this.#digests = new Map(
      [...passwords].filter(([id]) => locked.has(id)).map(([id, value]) => [id, digest(value)]),
    );
  }

  has(gameId: string): boolean {
    return this.#digests.has(gameId);
  }

  /** Throws PASSWORD_REQUIRED or PASSWORD_WRONG unless the game is open or the password right. */
  check(gameId: string | null, password: string | undefined): void {
    const expected = gameId === null ? undefined : this.#digests.get(gameId);
    if (!expected) return;
    if (!password) throw new DomainError('PASSWORD_REQUIRED');
    if (!timingSafeEqual(digest(password), expected)) throw new DomainError('PASSWORD_WRONG');
  }
}
