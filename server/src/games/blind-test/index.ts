import { blindTestContract } from '@mini-jeux/shared/games/blind-test';
import type {
  BlindTestContract,
  BlindTestRole,
  BlindTestView,
  Found,
  Music,
  Side,
  SoundStatus,
} from '@mini-jeux/shared/games/blind-test';
import {
  ANSWER_MS,
  FULL_POINTS,
  TEAM_NAMES,
  WORK_POINTS,
} from '@mini-jeux/shared/games/blind-test-data';
import { rank } from '../../core/engine/helpers.ts';
import { defineGame } from '../../core/engine/types.ts';
import type { GameContext, ViewContext } from '../../core/engine/types.ts';
import { drawDeck } from './deck.ts';
import type { Track } from './deck.ts';
import { readTrack } from './tracks.ts';

export interface BlindTestState {
  /** 0: everyone for themselves. */
  teams: number;
  wanted: number;
  listenMs: number;
  bonus: boolean;

  presenter: string | null;
  tv: string | null;
  /** Team of each participant, the presenter and the television included (not used then). */
  team: Map<string, number>;
  /** Somebody chose their team: they are no longer dealt again when a role changes. */
  teamsChosen: boolean;
  /** Who plays, fixed when the first track is drawn. */
  contestants: string[];
  scores: Map<string, number>;

  /** The music of the server. */
  tracks: Track[];
  /** Categories left out by the presenter. */
  off: Set<string>;
  deck: Track[];
  /** Index of the current track in the deck, and its 1-based number in the game. */
  cursor: number;
  round: number;
  total: number;

  sound: SoundStatus;
  music: Music;
  /** Listening time left when the music is stopped. */
  leftMs: number;
  locked: Set<string>;
  buzz: { player: string; side: string; answerBy: number } | null;
  found: { player: string; side: string; points: number } | null;
}

type Ctx = GameContext<BlindTestContract>;
type Players = ViewContext<BlindTestContract>['players'];

/** After a wrong answer, the others get at least this long to listen. */
const SECOND_CHANCE_MS = 5_000;
const SILENCE: Music = { status: 'stopped', positionMs: 0, since: 0, endsAt: null };

const roleOf = (state: BlindTestState, id: string): BlindTestRole =>
  id === state.presenter ? 'presenter' : id === state.tv ? 'tv' : 'player';

const presenterOnly = (state: BlindTestState, ctx: Ctx, from: string): void => {
  if (from !== state.presenter) ctx.reject('NOT_PRESENTER');
};

const televisionOnly = (state: BlindTestState, ctx: Ctx, from: string): void => {
  if (from !== state.tv) ctx.reject('NOT_TELEVISION');
};

// ------------------------------------------------------------------ players and teams

/** The people who would play if the game started now. */
function candidates(state: BlindTestState, players: Players): string[] {
  return players
    .all()
    .filter((player) => player.present && roleOf(state, player.id) === 'player')
    .map((player) => player.id);
}

const sideId = (state: BlindTestState, player: string): string =>
  state.teams === 0 ? player : `team-${state.team.get(player) ?? 0}`;

/** Spreads the players evenly over the teams. */
function dealTeams(state: BlindTestState, ctx: Ctx, random: boolean): void {
  if (state.teams === 0) return;
  const players = candidates(state, ctx.players);
  const order = random ? ctx.random.shuffle(players) : players;
  order.forEach((player, index) => state.team.set(player, index % state.teams));
}

/** After a change of roles: new teams, or a place for whoever has none once they are chosen. */
function placePlayers(state: BlindTestState, ctx: Ctx): void {
  if (!state.teamsChosen) return dealTeams(state, ctx, false);
  for (const player of candidates(state, ctx.players)) {
    if (!state.team.has(player)) state.team.set(player, 0);
  }
}

/** The players or teams, in a fixed order. Before the start, the empty teams are there too. */
function sidesOf(state: BlindTestState, players: Players, started: boolean): Side[] {
  const ids = started ? state.contestants : candidates(state, players);
  const member = (id: string) => ({ id, nickname: players.get(id)?.nickname ?? '?' });
  if (state.teams === 0) {
    return ids.map((id, color) => ({
      id,
      name: member(id).nickname,
      color,
      members: [member(id)],
      score: state.scores.get(id) ?? 0,
    }));
  }
  return Array.from({ length: state.teams }, (_, team) => ({
    id: `team-${team}`,
    name: TEAM_NAMES[team]!,
    color: team,
    members: ids.filter((id) => state.team.get(id) === team).map(member),
    score: state.scores.get(`team-${team}`) ?? 0,
  })).filter((side) => !started || side.members.length > 0);
}

/** Nobody left can answer: every player still there belongs to a side that was wrong. */
function everyoneLocked(state: BlindTestState, ctx: Ctx): boolean {
  const awaited = new Set(ctx.players.awaited());
  const playing = state.contestants.filter((id) => awaited.has(id));
  return playing.length > 0 && playing.every((id) => state.locked.has(sideId(state, id)));
}

// ------------------------------------------------------------------ music

function run(state: BlindTestState, ctx: Ctx, limitMs: number | null): void {
  const now = ctx.now();
  state.music = {
    status: 'running',
    positionMs: state.music.positionMs,
    since: now,
    endsAt: limitMs === null ? null : now + limitMs,
  };
  if (limitMs !== null) ctx.schedule('listen', limitMs);
}

/** Stops the music where it is (nothing to do when it is not running). */
function hold(state: BlindTestState, ctx: Ctx, status: 'paused' | 'over' = 'paused'): void {
  const { music } = state;
  if (music.status !== 'running') return;
  const now = ctx.now();
  ctx.cancel('listen');
  state.leftMs = music.endsAt === null ? 0 : Math.max(0, music.endsAt - now);
  state.music = {
    status,
    positionMs: music.positionMs + (now - music.since),
    since: now,
    endsAt: null,
  };
}

// ------------------------------------------------------------------ course of the game

function setTrack(state: BlindTestState, cursor: number): void {
  state.cursor = cursor;
  state.sound = 'loading';
  state.music = SILENCE;
  state.leftMs = state.listenMs;
  state.locked.clear();
  state.buzz = null;
  state.found = null;
}

/** The track after the current one: the television downloads it in advance. */
const following = (state: BlindTestState): string | null =>
  state.deck[state.cursor + 1]?.id ?? null;

const playable = (state: BlindTestState) =>
  state.tracks.filter((track) => !state.off.has(track.category));

function start(state: BlindTestState, ctx: Ctx): void {
  if (state.tv === null) ctx.reject('TELEVISION_NOT_READY');
  const tracks = playable(state);
  if (tracks.length === 0) ctx.reject('NO_TRACKS');
  const players = candidates(state, ctx.players);
  const sides = new Set(players.map((id) => sideId(state, id)));
  if (sides.size < (state.teams === 0 ? 1 : 2)) ctx.reject('TEAMS_EMPTY');
  state.contestants = players;
  state.deck = drawDeck(tracks, ctx.random);
  state.total = Math.min(state.wanted, state.deck.length);
  state.round = 1;
  setTrack(state, 0);
  ctx.goto('ready');
}

function play(state: BlindTestState, ctx: Ctx): void {
  if (state.sound !== 'ready') ctx.reject('TELEVISION_NOT_READY');
  ctx.content.markPlayed(state.deck[state.cursor]!.id);
  ctx.goto('playing');
  run(state, ctx, state.listenMs);
}

/** Another track instead of the current one; without any left, the game stops there. */
function swap(state: BlindTestState, ctx: Ctx): void {
  if (state.cursor + 1 < state.deck.length) {
    // The tracks after the last one planned are the spare ones.
    state.total = Math.min(state.total, state.round + state.deck.length - state.cursor - 2);
    setTrack(state, state.cursor + 1);
  } else if (state.round > 1) {
    state.round--;
    ctx.goto('podium');
  } else {
    ctx.reject('NO_TRACKS');
  }
}

function next(state: BlindTestState, ctx: Ctx): void {
  if (state.round >= state.total) {
    ctx.goto('podium');
    return;
  }
  state.round++;
  setTrack(state, state.cursor + 1);
  ctx.goto('ready');
}

/** Back to the music after a buzz that did not find the answer. */
function carryOn(state: BlindTestState, ctx: Ctx): void {
  state.buzz = null;
  ctx.goto('playing');
  if (state.music.status !== 'over' && state.sound === 'ready') {
    run(state, ctx, Math.max(state.leftMs, SECOND_CHANCE_MS));
  }
}

function adjust(
  state: BlindTestState,
  ctx: Ctx,
  from: string,
  { side, delta }: { side: string; delta: number },
): void {
  presenterOnly(state, ctx, from);
  if (!sidesOf(state, ctx.players, true).some((candidate) => candidate.id === side)) {
    ctx.reject('NOT_A_PLAYER');
  }
  state.scores.set(side, Math.max(0, (state.scores.get(side) ?? 0) + delta));
}

function pause(state: BlindTestState, ctx: Ctx, from: string): void {
  presenterOnly(state, ctx, from);
  if (state.music.status !== 'running') ctx.reject('NOT_NOW');
  hold(state, ctx);
}

function finish(state: BlindTestState, ctx: Ctx, from: string): void {
  presenterOnly(state, ctx, from);
  ctx.goto('podium');
}

/** The television says whether it can play the current track. */
function sound(
  state: BlindTestState,
  ctx: Ctx,
  from: string,
  { track, status }: { track: string; status: Exclude<SoundStatus, 'loading'> },
): void {
  televisionOnly(state, ctx, from);
  // Late news about an earlier track.
  if (state.deck[state.cursor]?.id !== track) return;
  state.sound = status;
  if (status !== 'ready') hold(state, ctx);
}

export const blindTestGame = defineGame<BlindTestContract, BlindTestState, BlindTestView>({
  contract: blindTestContract,
  content: 'audio',
  setup(ctx, { players, host, settings }) {
    const state: BlindTestState = {
      teams: Number(settings.teams),
      wanted: settings.tracks,
      listenMs: Number(settings.listen) * 1000,
      bonus: settings.bonus,
      // Whoever launches the game presents it.
      presenter: players.includes(host) ? host : null,
      tv: null,
      team: new Map(),
      teamsChosen: false,
      contestants: [],
      scores: new Map(),
      tracks: ctx.content.list().flatMap(({ id, title, played }) => {
        const info = readTrack(title);
        return info ? [{ id, ...info, heard: played }] : [];
      }),
      off: new Set(),
      deck: [],
      cursor: 0,
      round: 0,
      total: 0,
      sound: 'loading',
      music: SILENCE,
      leftMs: 0,
      locked: new Set(),
      buzz: null,
      found: null,
    };
    dealTeams(state, ctx, false);
    return state;
  },
  initialPhase: 'setup',
  phases: {
    setup: {
      actions: ['tv', 'present', 'team', 'shuffle', 'category', 'start'],
      next: ['ready'],
      on: {
        tv(state, ctx, from, { player }) {
          presenterOnly(state, ctx, from);
          if (player === from || (player !== null && !ctx.players.get(player)?.present)) {
            ctx.reject('UNKNOWN_DEVICE');
          }
          state.tv = player;
          placePlayers(state, ctx);
        },
        present(state, ctx, from) {
          if (state.presenter !== null) ctx.reject('ROLE_TAKEN');
          state.presenter = from;
          if (state.tv === from) state.tv = null;
          placePlayers(state, ctx);
        },
        team(state, ctx, from, { team }) {
          if (roleOf(state, from) !== 'player') ctx.reject('NOT_A_PLAYER');
          if (team >= state.teams) ctx.reject('NO_TEAMS');
          state.team.set(from, team);
          state.teamsChosen = true;
        },
        shuffle(state, ctx, from) {
          presenterOnly(state, ctx, from);
          if (state.teams === 0) ctx.reject('NO_TEAMS');
          dealTeams(state, ctx, true);
          state.teamsChosen = true;
        },
        category(state, ctx, from, { name, enabled }) {
          presenterOnly(state, ctx, from);
          if (enabled) state.off.delete(name);
          else if (state.tracks.some((track) => track.category === name)) state.off.add(name);
        },
        start(state, ctx, from) {
          presenterOnly(state, ctx, from);
          start(state, ctx);
        },
      },
    },
    ready: {
      actions: ['sound', 'play', 'swap', 'adjust', 'finish'],
      next: ['playing', 'podium'],
      on: {
        sound,
        play(state, ctx, from) {
          presenterOnly(state, ctx, from);
          play(state, ctx);
        },
        swap(state, ctx, from) {
          presenterOnly(state, ctx, from);
          swap(state, ctx);
        },
        adjust,
        finish,
      },
    },
    playing: {
      actions: ['sound', 'pause', 'resume', 'replay', 'buzz', 'reveal', 'finish'],
      next: ['buzzed', 'reveal', 'podium'],
      on: {
        sound,
        pause,
        /** After a pause: the time that was left. After the end: a whole new listening time. */
        resume(state, ctx, from) {
          presenterOnly(state, ctx, from);
          if (state.music.status === 'running') ctx.reject('NOT_NOW');
          if (state.sound !== 'ready') ctx.reject('TELEVISION_NOT_READY');
          const over = state.music.status === 'over' || state.leftMs === 0;
          run(state, ctx, over ? state.listenMs : state.leftMs);
        },
        replay(state, ctx, from) {
          presenterOnly(state, ctx, from);
          if (state.sound !== 'ready') ctx.reject('TELEVISION_NOT_READY');
          state.music = SILENCE;
          run(state, ctx, state.listenMs);
        },
        buzz(state, ctx, from, { round }) {
          if (!state.contestants.includes(from)) ctx.reject('NOT_A_PLAYER');
          if (round !== state.round) ctx.reject('TOO_LATE');
          const side = sideId(state, from);
          if (state.locked.has(side)) ctx.reject('LOCKED_OUT');
          if (state.music.status !== 'running' && state.music.status !== 'over') {
            ctx.reject('NOT_NOW');
          }
          hold(state, ctx);
          state.buzz = { player: from, side, answerBy: ctx.now() + ANSWER_MS };
          ctx.goto('buzzed');
        },
        reveal(state, ctx, from) {
          presenterOnly(state, ctx, from);
          hold(state, ctx);
          ctx.goto('reveal');
        },
        finish,
      },
      timer: (state, ctx) => hold(state, ctx, 'over'),
    },
    buzzed: {
      actions: ['sound', 'judge', 'finish'],
      next: ['playing', 'reveal', 'podium'],
      on: {
        sound,
        judge(state, ctx, from, { verdict }) {
          presenterOnly(state, ctx, from);
          const { player, side } = state.buzz!;
          if (verdict === 'full' || verdict === 'work') {
            const points = verdict === 'full' && state.bonus ? FULL_POINTS : WORK_POINTS;
            state.found = { player, side, points };
            state.scores.set(side, (state.scores.get(side) ?? 0) + points);
            ctx.goto('reveal');
            return;
          }
          if (verdict === 'wrong') {
            state.locked.add(side);
            if (everyoneLocked(state, ctx)) {
              ctx.goto('reveal');
              return;
            }
          }
          carryOn(state, ctx);
        },
        finish,
      },
    },
    reveal: {
      actions: ['sound', 'pause', 'resume', 'next', 'adjust', 'finish'],
      next: ['ready', 'podium'],
      /** The music goes on while everybody comments on the answer. */
      enter(state, ctx) {
        state.buzz = null;
        if (state.sound === 'ready') run(state, ctx, null);
      },
      on: {
        sound,
        pause,
        resume(state, ctx, from) {
          presenterOnly(state, ctx, from);
          if (state.music.status === 'running') ctx.reject('NOT_NOW');
          if (state.sound !== 'ready') ctx.reject('TELEVISION_NOT_READY');
          run(state, ctx, null);
        },
        next(state, ctx, from) {
          presenterOnly(state, ctx, from);
          next(state, ctx);
        },
        adjust,
        finish,
      },
    },
    podium: {
      actions: ['finish'],
      next: [],
      enter: (state, ctx) => hold(state, ctx),
      on: {
        finish(state, ctx, from) {
          // The presenter is gone: anybody can bring everyone back to the lobby.
          const here = state.presenter !== null && ctx.players.get(state.presenter)?.connected;
          if (here) presenterOnly(state, ctx, from);
          ctx.end([]);
        },
      },
    },
  },
  view(state, viewer, ctx): BlindTestView {
    const role = roleOf(state, viewer);
    const presenter = state.presenter === null ? undefined : ctx.players.get(state.presenter);
    const tv = state.tv === null ? undefined : ctx.players.get(state.tv);
    const common = {
      role,
      presenter: presenter ? { name: presenter.nickname, connected: presenter.connected } : null,
      tv: tv ? { id: tv.id, name: tv.nickname, connected: tv.connected } : null,
      sides: sidesOf(state, ctx.players, ctx.phase !== 'setup'),
    };

    if (ctx.phase === 'setup') {
      const presents = role === 'presenter';
      const categories = new Map<string, { count: number; fresh: number }>();
      for (const track of state.tracks) {
        const entry = categories.get(track.category) ?? { count: 0, fresh: 0 };
        entry.count++;
        if (!track.heard) entry.fresh++;
        categories.set(track.category, entry);
      }
      return {
        phase: 'setup',
        ...common,
        teams: state.teams,
        wanted: state.wanted,
        devices: !presents
          ? []
          : ctx.players
              .all()
              .filter((player) => player.present && player.id !== state.presenter)
              .map(({ id, nickname }) => ({ id, nickname })),
        categories: !presents
          ? []
          : [...categories].map(([name, counts]) => ({
              name,
              ...counts,
              enabled: !state.off.has(name),
            })),
      };
    }

    if (ctx.phase === 'podium') {
      const ranking = rank(common.sides.map((side) => ({ ...side, playerId: side.id })));
      return {
        phase: 'podium',
        ...common,
        ranking: ranking.map(({ playerId: _, ...side }) => side),
        played: state.round,
      };
    }

    const track = state.deck[state.cursor]!;
    const answer = { work: track.work, title: track.title };
    const round = {
      ...common,
      round: state.round,
      total: state.total,
      sound: state.sound,
      music: state.music,
      locked: [...state.locked],
      bonus: state.bonus,
      track: role === 'tv' ? { id: track.id, startMs: track.startMs } : null,
      next: role === 'tv' && state.round < state.total ? following(state) : null,
      answer: role === 'presenter' ? answer : null,
    };
    const member = (id: string) => ({ id, nickname: ctx.players.get(id)?.nickname ?? '?' });
    if (ctx.phase === 'reveal') {
      const found: Found | null = state.found && {
        side: state.found.side,
        player: member(state.found.player),
        points: state.found.points,
      };
      return { phase: 'reveal', ...round, answer, found };
    }
    if (ctx.phase === 'buzzed') {
      const { player, side, answerBy } = state.buzz!;
      return { phase: 'buzzed', ...round, by: member(player), side, answerBy };
    }
    return { phase: ctx.phase, ...round };
  },
  /** The music only goes to the television, one track after the other. */
  canRead(state, viewer, ref) {
    if (ref.kind !== 'content' || viewer !== state.tv || state.round === 0) return false;
    return ref.id === state.deck[state.cursor]?.id || ref.id === following(state);
  },
  onSkip(state, ctx) {
    switch (ctx.phase) {
      case 'setup':
        return start(state, ctx);
      case 'ready':
        return state.sound === 'ready' ? play(state, ctx) : swap(state, ctx);
      case 'playing':
        hold(state, ctx);
        return ctx.goto('reveal');
      case 'buzzed':
        return ctx.goto('reveal');
      case 'reveal':
        return next(state, ctx);
      default:
        return ctx.end([]);
    }
  },
  onPlayerChange(state, ctx, { playerId, kind }) {
    // Nothing is heard any more: the clock must not run in the meantime.
    if (playerId === state.tv && (kind === 'disconnected' || kind === 'left')) {
      state.sound = 'loading';
      hold(state, ctx);
      if (kind === 'left') {
        state.tv = null;
      }
    }
    if (playerId === state.presenter && kind === 'left') {
      state.presenter = null;
      if (ctx.phase !== 'setup' && ctx.phase !== 'podium') ctx.goto('podium');
      return;
    }
    if (kind !== 'left' && kind !== 'unawaited') return;
    if (ctx.phase === 'setup') {
      placePlayers(state, ctx);
    } else if (ctx.phase === 'playing' && everyoneLocked(state, ctx)) {
      hold(state, ctx);
      ctx.goto('reveal');
    }
  },
});
