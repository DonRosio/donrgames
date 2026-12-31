import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.ts';
import type { App } from '../../app.ts';
import { ConfigError, loadConfig } from '../../config.ts';
import { testConfig } from '../../test/helpers.ts';
import { fixtureGame } from '../engine/fixtures/fixture-game.ts';
import type { AnyGameDefinition } from '../engine/types.ts';

const lockedGame = (id: string, locked: true | 'create'): AnyGameDefinition => ({
  ...fixtureGame,
  contract: { ...fixtureGame.contract, meta: { ...fixtureGame.contract.meta, id, locked } },
});
const games = [fixtureGame, lockedGame('secret', true), lockedGame('party', 'create')];
const PASSWORD = 'sesame';

let built: App;

beforeEach(async () => {
  built = await buildApp({
    config: testConfig({ GAME_PASSWORDS: `secret=${PASSWORD},party=${PASSWORD}` }),
    games,
    sweepIntervalMs: 0,
  });
});

afterEach(async () => {
  await built.app.close();
});

const post = async (url: string, payload: object, remoteAddress = '10.0.0.1') => {
  const response = await built.app.inject({ method: 'POST', url, payload, remoteAddress });
  return { status: response.statusCode, body: response.json() as Record<string, string> };
};
const create = (extra: object = {}, ip?: string) =>
  post('/api/rooms', { nickname: 'Léa', gameId: 'secret', ...extra }, ip);
const join = (code: string, nickname: string, extra: object = {}, ip?: string) =>
  post('/api/rooms/join', { code, nickname, ...extra }, ip);

describe('locked games', () => {
  it('need their password to create a room and to join it', async () => {
    expect((await create()).body).toEqual({ error: 'PASSWORD_REQUIRED' });
    expect(await create({ password: 'wrong' })).toEqual({
      status: 403,
      body: { error: 'PASSWORD_WRONG' },
    });
    const { status, body } = await create({ password: PASSWORD });
    expect(status).toBe(201);
    const code = body.code!;
    expect((await join(code, 'Tom')).body).toEqual({ error: 'PASSWORD_REQUIRED' });
    expect((await join(code, 'Tom', { password: 'nope' })).body).toEqual({
      error: 'PASSWORD_WRONG',
    });
    expect((await join(code, 'Tom', { password: PASSWORD })).status).toBe(200);
  });

  it('may only guard the creation: the code of the room is then enough for the guests', async () => {
    expect((await create({ gameId: 'party' })).body).toEqual({ error: 'PASSWORD_REQUIRED' });
    expect((await create({ gameId: 'party', password: 'wrong' })).body).toEqual({
      error: 'PASSWORD_WRONG',
    });
    const { body } = await create({ gameId: 'party', password: PASSWORD });
    expect((await join(body.code!, 'Tom')).status).toBe(200);
  });

  it('do not change the other games', async () => {
    const { body } = await create({ gameId: 'fixture' });
    expect((await join(body.code!, 'Tom')).status).toBe(200);
  });

  it('block a client after 10 wrong passwords, even with the right one, and nobody else', async () => {
    const { body } = await create({ password: PASSWORD }, '10.0.0.9');
    for (let i = 0; i < 10; i++) await join(body.code!, 'Tom', { password: `guess${i}` });
    expect((await join(body.code!, 'Tom', { password: PASSWORD })).body).toEqual({
      error: 'RATE_LIMITED',
    });
    expect((await join(body.code!, 'Zoé', { password: PASSWORD }, '10.0.0.2')).status).toBe(200);
  });

  it('are not offered at all without a password configured', async () => {
    const open = await buildApp({ config: testConfig(), games, sweepIntervalMs: 0 });
    const catalog = (await open.app.inject('/api/games')).json() as { meta: { id: string } }[];
    expect(catalog.map((game) => game.meta.id)).toEqual(['fixture']);
    const response = await open.app.inject({
      method: 'POST',
      url: '/api/rooms',
      payload: { nickname: 'Léa', gameId: 'secret' },
    });
    expect(response.json()).toEqual({ error: 'GAME_NOT_FOUND' });
    await open.app.close();
  });

  it('read their passwords from the configuration, never repeating them in an error', () => {
    const config = loadConfig({ GAME_PASSWORDS: 'secret=a=b, other=c' });
    expect([...config.gamePasswords]).toEqual([
      ['secret', 'a=b'],
      ['other', 'c'],
    ]);
    const broken = () => loadConfig({ GAME_PASSWORDS: 'hunter2' });
    expect(broken).toThrow(ConfigError);
    expect(broken).not.toThrow(/hunter2/);
  });
});
