import { describe, expect, it } from 'vitest';
import type { BlindTestView } from '@mini-jeux/shared/games/blind-test';
import { createHarness } from '../../core/engine/harness.ts';
import { seededRandom } from '../../core/engine/random.ts';
import { validateGameDefinition } from '../../core/engine/validate.ts';
import { drawDeck } from './deck.ts';
import type { Track } from './deck.ts';
import { blindTestGame } from './index.ts';

// "pat" presents (the host), "tele" is the computer plugged into the television.
const PLAYERS = ['pat', 'tele', 'ana', 'bob', 'cam', 'dan'];

const track = (id: string, category = 'Films', heard = false): Track => ({
  id,
  category,
  work: `Œuvre ${id}`,
  title: `Titre ${id}`,
  startMs: 0,
  heard,
});
const TRACKS = [
  ...['f1', 'f2', 'f3', 'f4'].map((id) => track(id)),
  ...['a1', 'a2'].map((id) => track(id, 'Animés')),
  ...['j1', 'j2'].map((id) => track(id, 'Jeux vidéo')),
];

/** As the core gives them: the name of the file says everything. */
const content = (tracks: readonly Track[]) =>
  tracks.map(({ id, category, work, title }) => ({
    id,
    title: `${category}/${work} - ${title}${id === 'f1' ? ' @1m20' : ''}`,
    durationMs: 0,
  }));

type Settings = { teams?: '0' | '2' | '3' | '4'; tracks?: number; bonus?: boolean };

function open(settings: Settings = {}, tracks: readonly Track[] = TRACKS) {
  return createHarness(blindTestGame, {
    players: PLAYERS,
    settings: { tracks: 5, ...settings },
    content: content(tracks),
  });
}
type G = ReturnType<typeof open>;

const view = <P extends BlindTestView['phase']>(g: G, player: string, phase: P) => {
  const v = g.view(player);
  expect(v.phase).toBe(phase);
  return v as BlindTestView & { phase: P };
};
const ok = { ok: true };
const refused = (error: string) => ({ ok: false, error });

/** Setup done, first track on the television, not started. */
function ready(settings: Settings = {}) {
  const g = open(settings);
  expect(chooseTv(g)).toEqual(ok);
  expect(g.act('pat', 'start')).toEqual(ok);
  loaded(g);
  return g;
}
const chooseTv = (g: G, player: string | null = 'tele') => g.act('pat', 'tv', { player });
const current = (g: G) => (g.view('tele') as { track: { id: string } }).track.id;
const loaded = (g: G, status = 'ready') =>
  expect(g.act('tele', 'sound', { track: current(g), status })).toEqual(ok);
const buzz = (g: G, player: string, round = 1) => g.act(player, 'buzz', { round });
const judge = (g: G, verdict: string) => g.act('pat', 'judge', { verdict });
const scores = (g: G) =>
  Object.fromEntries(g.view('ana').sides.map((side) => [side.name, side.score]));

function playing(settings: Settings = {}) {
  const g = ready(settings);
  expect(g.act('pat', 'play')).toEqual(ok);
  return g;
}

describe('blind test: setup', () => {
  it('is a valid definition', () => {
    expect(() => validateGameDefinition(blindTestGame)).not.toThrow();
  });

  it('makes the host the presenter, who chooses the television among the others', () => {
    const g = open();
    const devices = ['tele', 'ana', 'bob', 'cam', 'dan'];
    expect(view(g, 'pat', 'setup')).toMatchObject({
      role: 'presenter',
      tv: null,
      devices: devices.map((id) => ({ id, nickname: id })),
    });
    expect(view(g, 'ana', 'setup')).toMatchObject({ role: 'player', devices: [] });
    expect(view(g, 'ana', 'setup').sides.map((side) => side.id)).toEqual(devices);

    expect(g.act('tele', 'tv', { player: 'tele' })).toEqual(refused('NOT_PRESENTER'));
    expect(chooseTv(g, 'pat')).toEqual(refused('UNKNOWN_DEVICE'));
    expect(chooseTv(g, 'nobody')).toEqual(refused('UNKNOWN_DEVICE'));
    expect(chooseTv(g)).toEqual(ok);
    expect(view(g, 'tele', 'setup').role).toBe('tv');
    expect(view(g, 'ana', 'setup').sides.map((side) => side.id)).toEqual(devices.slice(1));

    // Wrong screen: the presenter chooses another one, and the first one plays again.
    chooseTv(g, 'ana');
    expect(view(g, 'tele', 'setup').role).toBe('player');
    expect(view(g, 'pat', 'setup').tv).toEqual({ id: 'ana', name: 'ana', connected: true });
    chooseTv(g, null);
    expect(view(g, 'pat', 'setup').tv).toBeNull();
  });

  it('gives the place of a presenter who left to whoever takes it', () => {
    const g = open();
    chooseTv(g);
    expect(g.act('ana', 'present')).toEqual(refused('ROLE_TAKEN'));
    g.leave('pat');
    expect(view(g, 'ana', 'setup').presenter).toBeNull();
    expect(g.act('ana', 'present')).toEqual(ok);
    expect(view(g, 'bob', 'setup').presenter).toEqual({ name: 'ana', connected: true });
    expect(view(g, 'ana', 'setup').devices.map((device) => device.id)).not.toContain('pat');
    expect(g.act('ana', 'start')).toEqual(ok);
  });

  it('reads the music of the server, and only shows the categories to the presenter', () => {
    const g = open();
    chooseTv(g);
    expect(view(g, 'pat', 'setup').categories).toEqual([
      { name: 'Films', count: 4, fresh: 4, enabled: true },
      { name: 'Animés', count: 2, fresh: 2, enabled: true },
      { name: 'Jeux vidéo', count: 2, fresh: 2, enabled: true },
    ]);
    const hints = /Films|Animés|Jeux vidéo/;
    for (const player of ['tele', 'ana']) {
      expect(JSON.stringify(g.view(player))).not.toMatch(hints);
    }
    g.act('pat', 'start');
    loaded(g);
    g.act('pat', 'play');
    for (const player of ['tele', 'ana']) {
      expect(JSON.stringify(g.view(player))).not.toMatch(hints);
    }
    g.act('pat', 'reveal');
    expect(JSON.stringify(g.view('tele'))).not.toMatch(hints);
  });

  it('says what is missing before starting', () => {
    const g = open({ teams: '2' }, [track('a')]);
    expect(g.act('ana', 'start')).toEqual(refused('NOT_PRESENTER'));
    expect(g.act('pat', 'start')).toEqual(refused('TELEVISION_NOT_READY'));
    chooseTv(g);
    g.act('pat', 'category', { name: 'Films', enabled: false });
    expect(g.act('pat', 'start')).toEqual(refused('NO_TRACKS'));
    g.act('pat', 'category', { name: 'Films', enabled: true });
    for (const player of ['ana', 'bob', 'cam', 'dan']) g.act(player, 'team', { team: 1 });
    expect(g.act('pat', 'start')).toEqual(refused('TEAMS_EMPTY'));
    g.act('ana', 'team', { team: 0 });
    expect(g.act('pat', 'start')).toEqual(ok);
    // Fewer tracks than asked for.
    expect(view(g, 'ana', 'ready')).toMatchObject({ round: 1, total: 1 });
  });

  it('leaves out a category', () => {
    const g = open({ tracks: 100 });
    chooseTv(g);
    g.act('pat', 'category', { name: 'Films', enabled: false });
    g.act('pat', 'start');
    expect(g.state.deck.map((item) => item.id).sort()).toEqual(['a1', 'a2', 'j1', 'j2']);
  });
});

describe('blind test: teams', () => {
  const members = (g: G) =>
    g.view('ana').sides.map((side) => side.members.map((member) => member.id));

  it('spreads the players evenly, and again when a role changes', () => {
    const g = open({ teams: '2' });
    chooseTv(g);
    expect(members(g)).toEqual([
      ['ana', 'cam'],
      ['bob', 'dan'],
    ]);
  });

  it('finds a team for the television that plays again, without touching the others', () => {
    const g = open({ teams: '2' });
    chooseTv(g);
    g.act('ana', 'team', { team: 1 });
    const before = members(g).flat();
    chooseTv(g, null);
    expect(members(g).flat().sort()).toEqual([...before, 'tele'].sort());
    expect(members(g)[1]).toContain('ana');
  });

  it('lets the players choose, and the presenter mix them', () => {
    const g = open({ teams: '3' });
    chooseTv(g);
    expect(g.act('ana', 'team', { team: 3 })).toEqual(refused('NO_TEAMS'));
    expect(g.act('tele', 'team', { team: 1 })).toEqual(refused('NOT_A_PLAYER'));
    expect(g.act('ana', 'team', { team: 2 })).toEqual(ok);
    expect(members(g)[2]).toContain('ana');
    expect(g.act('ana', 'shuffle')).toEqual(refused('NOT_PRESENTER'));
    expect(g.act('pat', 'shuffle')).toEqual(ok);
    expect(
      members(g)
        .map((team) => team.length)
        .sort(),
    ).toEqual([1, 1, 2]);
  });

  it('scores and locks a whole team', () => {
    const g = playing({ teams: '2' });
    buzz(g, 'ana');
    judge(g, 'wrong');
    expect(buzz(g, 'cam')).toEqual(refused('LOCKED_OUT'));
    expect(buzz(g, 'dan')).toEqual(ok);
    judge(g, 'full');
    expect(scores(g)).toEqual({ Rouges: 0, Bleus: 2 });
    expect(view(g, 'ana', 'reveal').found).toEqual({
      side: 'team-1',
      player: { id: 'dan', nickname: 'dan' },
      points: 2,
    });
  });

  it('has no team when everyone plays for themselves', () => {
    const g = open();
    expect(g.act('ana', 'team', { team: 0 })).toEqual(refused('NO_TEAMS'));
    expect(g.act('pat', 'shuffle')).toEqual(refused('NO_TEAMS'));
  });
});

describe('blind test: a track', () => {
  it('only tells the answer to the presenter, and the track to the television', () => {
    const g = playing();
    const secret = view(g, 'pat', 'playing').answer!;
    expect(secret.work).toMatch(/^Œuvre/);
    for (const player of ['tele', 'ana']) {
      expect(JSON.stringify(g.view(player))).not.toContain(secret.work);
      expect(JSON.stringify(g.view(player))).not.toContain(secret.title);
    }
    expect(view(g, 'ana', 'playing').track).toBeNull();
    expect(view(g, 'pat', 'playing').track).toBeNull();
    buzz(g, 'ana');
    expect(JSON.stringify(g.view('ana'))).not.toContain(secret.work);
    judge(g, 'work');
    expect(view(g, 'ana', 'reveal').answer).toEqual(secret);
  });

  it('only lets the television download the current track and the next one', () => {
    const g = open({ tracks: 2 });
    const read = (player: string, id: string) => g.canRead(player, { kind: 'content', id });
    chooseTv(g);
    expect(TRACKS.some(({ id }) => read('tele', id))).toBe(false);
    g.act('pat', 'start');
    const { track: now, next } = view(g, 'tele', 'ready');
    expect(
      TRACKS.filter(({ id }) => read('tele', id))
        .map(({ id }) => id)
        .sort(),
    ).toEqual([now!.id, next!].sort());
    for (const player of ['pat', 'ana']) {
      expect(TRACKS.some(({ id }) => read(player, id))).toBe(false);
      expect(view(g, player, 'ready')).toMatchObject({ track: null, next: null });
    }
    loaded(g);
    g.act('pat', 'play');
    g.act('pat', 'reveal');
    g.act('pat', 'next');
    expect(current(g)).toBe(next);
    expect(read('tele', now!.id)).toBe(false);
    // Last track: nothing to download in advance.
    expect(view(g, 'tele', 'ready').next).toBeNull();
  });

  it('tells the television where the extract starts, and remembers what was played', () => {
    const g = open({ tracks: 1 }, [track('f1')]);
    chooseTv(g);
    g.act('pat', 'start');
    expect(view(g, 'tele', 'ready').track).toEqual({ id: 'f1', startMs: 80_000 });
    loaded(g);
    expect(g.played).toEqual([]);
    g.act('pat', 'play');
    expect(g.played).toEqual(['f1']);
  });

  it('waits for the television before playing', () => {
    const g = open();
    chooseTv(g);
    g.act('pat', 'start');
    expect(g.act('pat', 'play')).toEqual(refused('TELEVISION_NOT_READY'));
    // News about another track are ignored.
    g.act('tele', 'sound', { track: 'zzz', status: 'ready' });
    expect(view(g, 'pat', 'ready').sound).toBe('loading');
    loaded(g);
    expect(g.act('ana', 'play')).toEqual(refused('NOT_PRESENTER'));
    expect(buzz(g, 'ana')).toEqual(refused('WRONG_PHASE'));
    expect(g.act('pat', 'play')).toEqual(ok);
  });

  it('gives the first who presses the floor, and stops the music there', () => {
    const g = playing();
    g.advance(4_000);
    expect(buzz(g, 'bob')).toEqual(ok);
    expect(buzz(g, 'ana')).toEqual(refused('WRONG_PHASE'));
    const v = view(g, 'ana', 'buzzed');
    expect(v).toMatchObject({ by: { id: 'bob' }, side: 'bob' });
    expect(v.music).toMatchObject({ status: 'paused', positionMs: 4_000 });
    expect(v.answerBy).toBe(g.clock.now() + 10_000);
    expect(g.act('ana', 'judge', { verdict: 'full' })).toEqual(refused('NOT_PRESENTER'));
  });

  it('refuses the presenter, the television, and a press meant for an earlier track', () => {
    const g = playing();
    expect(buzz(g, 'pat')).toEqual(refused('NOT_A_PLAYER'));
    expect(buzz(g, 'tele')).toEqual(refused('NOT_A_PLAYER'));
    expect(buzz(g, 'ana', 2)).toEqual(refused('TOO_LATE'));
  });

  it('gives one point for the work, two with the title', () => {
    for (const [verdict, points] of [
      ['work', 1],
      ['full', 2],
    ] as const) {
      const g = playing();
      buzz(g, 'ana');
      judge(g, verdict);
      expect(scores(g)).toMatchObject({ ana: points, bob: 0 });
      // The music goes on during the comments.
      expect(view(g, 'ana', 'reveal').music).toMatchObject({ status: 'running', endsAt: null });
    }
    const g = playing({ bonus: false });
    buzz(g, 'ana');
    judge(g, 'full');
    expect(scores(g)).toMatchObject({ ana: 1 });
  });

  it('locks a wrong answer out until the next track, and plays on for the others', () => {
    const g = playing();
    g.advance(10_000);
    buzz(g, 'ana');
    g.advance(30_000);
    judge(g, 'wrong');
    const v = view(g, 'ana', 'playing');
    expect(v.locked).toEqual(['ana']);
    // The time of the answer does not count.
    expect(v.music).toMatchObject({ status: 'running', positionMs: 10_000 });
    expect(v.music.endsAt).toBe(g.clock.now() + 20_000);
    expect(buzz(g, 'ana')).toEqual(refused('LOCKED_OUT'));
    buzz(g, 'bob');
    judge(g, 'work');
    g.act('pat', 'next');
    loaded(g);
    g.act('pat', 'play');
    expect(buzz(g, 'ana', 2)).toEqual(ok);
  });

  it('leaves a few seconds to the others when the buzz came at the very end', () => {
    const g = playing();
    g.advance(29_000);
    buzz(g, 'ana');
    judge(g, 'wrong');
    expect(view(g, 'ana', 'playing').music.endsAt).toBe(g.clock.now() + 5_000);
  });

  it('forgets a buzz pressed by mistake', () => {
    const g = playing();
    buzz(g, 'ana');
    judge(g, 'cancel');
    expect(view(g, 'ana', 'playing').locked).toEqual([]);
    expect(buzz(g, 'ana')).toEqual(ok);
  });

  it('gives the answer when everybody was wrong', () => {
    const g = playing();
    for (const player of ['ana', 'bob', 'cam', 'dan']) {
      expect(buzz(g, player)).toEqual(ok);
      judge(g, 'wrong');
    }
    expect(view(g, 'ana', 'reveal').found).toBeNull();
  });

  it('stops at the end of the listening time, with the buzzers still on', () => {
    const g = playing();
    g.advance(29_999);
    expect(view(g, 'ana', 'playing').music.status).toBe('running');
    g.advance(1);
    expect(view(g, 'ana', 'playing').music).toMatchObject({ status: 'over', positionMs: 30_000 });
    expect(buzz(g, 'ana')).toEqual(ok);
    judge(g, 'wrong');
    expect(view(g, 'ana', 'playing').music.status).toBe('over');
    // More music on demand, from there or from the beginning.
    g.act('pat', 'resume');
    expect(view(g, 'ana', 'playing').music).toMatchObject({
      status: 'running',
      positionMs: 30_000,
      endsAt: g.clock.now() + 30_000,
    });
    g.act('pat', 'replay');
    expect(view(g, 'ana', 'playing').music).toMatchObject({ status: 'running', positionMs: 0 });
    g.act('pat', 'reveal');
    expect(view(g, 'ana', 'reveal').found).toBeNull();
  });

  it('pauses the music and the buzzers', () => {
    const g = playing();
    g.advance(12_000);
    expect(g.act('ana', 'pause')).toEqual(refused('NOT_PRESENTER'));
    expect(g.act('pat', 'pause')).toEqual(ok);
    expect(g.act('pat', 'pause')).toEqual(refused('NOT_NOW'));
    g.advance(60_000);
    expect(buzz(g, 'ana')).toEqual(refused('NOT_NOW'));
    g.act('pat', 'resume');
    expect(view(g, 'ana', 'playing').music).toMatchObject({
      positionMs: 12_000,
      endsAt: g.clock.now() + 18_000,
    });
  });

  it('replaces a track that cannot be played', () => {
    const g = ready({ tracks: 5 });
    const before = current(g);
    loaded(g, 'broken');
    expect(g.act('pat', 'play')).toEqual(refused('TELEVISION_NOT_READY'));
    expect(g.act('pat', 'swap')).toEqual(ok);
    expect(current(g)).not.toBe(before);
    expect(view(g, 'pat', 'ready')).toMatchObject({ round: 1, total: 5, sound: 'loading' });
    // 8 tracks: three spare ones, then the game gets shorter.
    for (let i = 0; i < 3; i++) g.act('pat', 'swap');
    expect(view(g, 'pat', 'ready')).toMatchObject({ round: 1, total: 4 });
    for (let i = 0; i < 3; i++) g.act('pat', 'swap');
    expect(view(g, 'pat', 'ready')).toMatchObject({ round: 1, total: 1 });
    expect(g.act('pat', 'swap')).toEqual(refused('NO_TRACKS'));
  });

  it('lets the presenter fix a score, never under zero', () => {
    const g = ready();
    expect(g.act('ana', 'adjust', { side: 'ana', delta: 1 })).toEqual(refused('NOT_PRESENTER'));
    expect(g.act('pat', 'adjust', { side: 'pat', delta: 1 })).toEqual(refused('NOT_A_PLAYER'));
    g.act('pat', 'adjust', { side: 'ana', delta: 1 });
    g.act('pat', 'adjust', { side: 'bob', delta: -1 });
    expect(scores(g)).toEqual({ ana: 1, bob: 0, cam: 0, dan: 0 });
  });
});

describe('blind test: the end', () => {
  it('plays distinct tracks, then shows the podium and goes back to the lobby', () => {
    const g = ready({ tracks: 5 });
    const heard = new Set<string>();
    for (let round = 1; round <= 5; round++) {
      heard.add(current(g));
      g.act('pat', 'play');
      expect(buzz(g, round % 2 === 0 ? 'bob' : 'ana', round)).toEqual(ok);
      judge(g, round === 1 ? 'full' : 'work');
      expect(g.act('pat', 'next')).toEqual(ok);
      if (round < 5) loaded(g);
    }
    expect(heard.size).toBe(5);
    const v = view(g, 'ana', 'podium');
    expect(v.played).toBe(5);
    expect(v.ranking.map(({ name, score, rank }) => [rank, name, score])).toEqual([
      [1, 'ana', 4],
      [2, 'bob', 2],
      [3, 'cam', 0],
      [3, 'dan', 0],
    ]);
    expect(g.act('ana', 'finish')).toEqual(refused('NOT_PRESENTER'));
    expect(g.act('pat', 'finish')).toEqual(ok);
    expect(g.ended).toBe(true);
  });

  it('can stop at any track', () => {
    const g = playing();
    g.act('pat', 'finish');
    expect(view(g, 'ana', 'podium').ranking).toHaveLength(4);
  });

  it('moves on with « Passer à la suite », whatever the step', () => {
    const g = ready({ tracks: 2 });
    g.skip();
    expect(g.phase).toBe('playing');
    buzz(g, 'ana');
    g.skip();
    expect(view(g, 'ana', 'reveal').found).toBeNull();
    g.skip();
    expect(g.phase).toBe('ready');
    g.skip(); // the television has not loaded it: another track
    expect(g.phase).toBe('ready');
    loaded(g);
    g.skip();
    g.skip();
    g.skip();
    expect(g.phase).toBe('podium');
    g.skip();
    expect(g.ended).toBe(true);
  });
});

describe('blind test: disconnections', () => {
  it('stops the clock while the television is away', () => {
    const g = playing();
    g.advance(5_000);
    g.disconnect('tele');
    expect(view(g, 'pat', 'playing')).toMatchObject({
      sound: 'loading',
      tv: { connected: false },
      music: { status: 'paused', positionMs: 5_000 },
    });
    g.advance(40_000);
    expect(g.act('pat', 'resume')).toEqual(refused('TELEVISION_NOT_READY'));
    g.reconnect('tele');
    loaded(g, 'blocked'); // the page was reloaded: its browser wants a click
    expect(view(g, 'pat', 'playing').sound).toBe('blocked');
    expect(g.act('pat', 'resume')).toEqual(refused('TELEVISION_NOT_READY'));
    loaded(g);
    g.act('pat', 'resume');
    expect(view(g, 'pat', 'playing').music).toMatchObject({
      status: 'running',
      endsAt: g.clock.now() + 25_000,
    });
  });

  it('keeps the presenter, who comes back to the same screen', () => {
    const g = playing();
    g.disconnect('pat');
    g.advance(120_000);
    expect(view(g, 'ana', 'playing').presenter).toEqual({ name: 'pat', connected: false });
    g.reconnect('pat');
    expect(g.act('pat', 'reveal')).toEqual(ok);
  });

  it('goes to the podium when the presenter leaves the room, and anybody can close it', () => {
    const g = playing();
    g.leave('pat');
    expect(g.phase).toBe('podium');
    expect(g.act('ana', 'finish')).toEqual(ok);
    expect(g.ended).toBe(true);
  });

  it('does not wait for the answer of a player who is gone', () => {
    const g = playing();
    for (const player of ['ana', 'bob', 'cam']) {
      buzz(g, player);
      judge(g, 'wrong');
    }
    expect(g.phase).toBe('playing');
    g.leave('dan');
    expect(g.phase).toBe('reveal');
    expect(scores(g)).toHaveProperty('dan', 0);
  });
});

describe('blind test: deck', () => {
  it('mixes the categories evenly, and keeps what was already heard for the end', () => {
    const tracks = [
      ...Array.from({ length: 30 }, (_, i) => track(`f${i}`)),
      ...Array.from({ length: 5 }, (_, i) => track(`a${i}`, 'Animés')),
      ...Array.from({ length: 5 }, (_, i) => track(`h${i}`, 'Jeux vidéo', true)),
    ];
    for (let seed = 1; seed <= 20; seed++) {
      const deck = drawDeck(tracks, seededRandom(seed));
      expect(new Set(deck.map((item) => item.id)).size).toBe(40);
      expect(deck.slice(0, 10).filter((item) => item.category === 'Animés')).toHaveLength(5);
      expect(deck.slice(35).every((item) => item.heard)).toBe(true);
    }
  });
});
