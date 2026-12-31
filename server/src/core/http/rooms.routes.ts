import type { FastifyInstance } from 'fastify';
import { isRoomCode, normalizeRoomCode } from '@mini-jeux/shared';
import type { SessionResponse } from '@mini-jeux/shared';
import { createRoomBodySchema, joinRoomBodySchema } from '@mini-jeux/shared/schemas';
import { DomainError } from '../lib/errors.ts';
import type { GameLocks } from '../lib/game-locks.ts';
import { FailureLimiter, FixedWindowLimiter } from '../lib/rate-limit.ts';
import type { Clock } from '../lib/time.ts';
import { parseInput } from '../lib/validation.ts';
import type { RoomManager } from '../rooms/room-manager.ts';

const MINUTE = 60_000;

export function registerRoomRoutes(
  app: FastifyInstance,
  deps: { rooms: RoomManager; clock: Clock; ipKey: (ip: string) => string; locks: GameLocks },
): { sweep(): void } {
  const { rooms, clock, ipKey, locks } = deps;
  const createLimiter = new FixedWindowLimiter({ limit: 5, windowMs: MINUTE, clock });
  const joinLimiter = new FixedWindowLimiter({ limit: 20, windowMs: MINUTE, clock });
  // Brute force on codes: 10 wrong codes in 10 minutes block the client for 10 minutes.
  const wrongCodes = new FailureLimiter({
    maxFailures: 10,
    windowMs: 10 * MINUTE,
    blockMs: 10 * MINUTE,
    clock,
  });

  // Same for the passwords of the locked games.
  const wrongPasswords = new FailureLimiter({
    maxFailures: 10,
    windowMs: 10 * MINUTE,
    blockMs: 10 * MINUTE,
    clock,
  });

  const checkPassword = (key: string, gameId: string | null, password: string | undefined) => {
    if (gameId === null || !locks.has(gameId)) return;
    if (wrongPasswords.isBlocked(key)) throw new DomainError('RATE_LIMITED');
    try {
      locks.check(gameId, password);
    } catch (error) {
      // Only a guess counts, not a form sent without a password.
      if (password) wrongPasswords.recordFailure(key);
      throw error;
    }
  };

  app.post('/api/rooms', async (request, reply) => {
    const key = ipKey(request.ip);
    if (!createLimiter.hit(key)) throw new DomainError('RATE_LIMITED');
    const { password, ...body } = parseInput(createRoomBodySchema, request.body);
    checkPassword(key, body.gameId ?? rooms.defaultGameId, password);
    const { room, token } = rooms.createRoom(body);
    request.log.info({ room: room.id }, 'room created');
    const response: SessionResponse = { code: room.code, token };
    return reply.code(201).send(response);
  });

  app.post('/api/rooms/join', async (request) => {
    const key = ipKey(request.ip);
    if (!joinLimiter.hit(key) || wrongCodes.isBlocked(key)) throw new DomainError('RATE_LIMITED');
    const body = parseInput(joinRoomBodySchema, request.body);
    const code = normalizeRoomCode(body.code);
    const target = isRoomCode(code) ? rooms.getRoom(code) : undefined;
    if (!target) {
      wrongCodes.recordFailure(key);
      throw new DomainError('ROOM_NOT_FOUND');
    }
    if (locks.guardsJoining(target.selectedGame)) {
      checkPassword(key, target.selectedGame, body.password);
    }
    const { room, token } = rooms.joinRoom({
      code,
      nickname: body.nickname,
    });
    request.log.info({ room: room.id }, 'player joined');
    const response: SessionResponse = { code: room.code, token };
    return response;
  });

  return {
    sweep() {
      createLimiter.sweep();
      joinLimiter.sweep();
      wrongCodes.sweep();
      wrongPasswords.sweep();
    },
  };
}
