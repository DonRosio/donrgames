import { z } from 'zod';
import { defineContract } from '../core/game.ts';
import { CATEGORY_MAX_LENGTH, TEXT_MAX_LENGTH, TRACKS_PER_MESSAGE } from './blind-test-data.ts';

const trackId = z.string().regex(/^[a-z0-9]{1,16}$/);
const category = z.string().trim().min(1).max(CATEGORY_MAX_LENGTH);
const nothing = z.strictObject({});

export const blindTestContract = defineContract({
  meta: {
    id: 'blind-test',
    name: 'Blind test',
    description:
      'Tous dans la même pièce : la musique passe sur la télé et chaque téléphone est un buzzer. Le premier qui appuie répond à voix haute, le présentateur juge.',
    minPlayers: 3,
    maxPlayers: 12,
    // The television and the presenter take part without playing.
    extraSeats: 2,
    replayable: true,
    // The game has its own podium (players or teams), shown on the television.
    ranked: false,
  },
  phases: ['setup', 'ready', 'playing', 'buzzed', 'reveal', 'podium'],
  settings: {
    teams: {
      kind: 'choice',
      label: 'Équipes',
      options: [
        { value: '0', label: 'Chacun pour soi' },
        { value: '2', label: '2 équipes' },
        { value: '3', label: '3 équipes' },
        { value: '4', label: '4 équipes' },
      ],
      default: '0',
    },
    tracks: { kind: 'int', label: 'Nombre de morceaux', min: 1, max: 100, default: 20 },
    listen: {
      kind: 'choice',
      label: "Durée d'écoute",
      options: [
        { value: '15', label: '15 secondes' },
        { value: '30', label: '30 secondes' },
        { value: '45', label: '45 secondes' },
        { value: '60', label: '1 minute' },
      ],
      default: '30',
    },
    bonus: { kind: 'boolean', label: 'Point bonus pour le titre exact', default: true },
  },
  actions: {
    /** Setup: what this device is. A free role only: nobody is pushed out of theirs. */
    role: { payload: z.strictObject({ role: z.enum(['presenter', 'tv', 'player']) }) },
    /** Setup, players: join a team. */
    team: { payload: z.strictObject({ team: z.number().int().min(0).max(3) }) },
    /** Setup, presenter: new random teams. */
    shuffle: { payload: nothing },
    /** Setup, television: the list of its music files, in several messages. Never the files. */
    tracks: {
      payload: z.strictObject({
        /** First message of a list: the previous list is dropped. */
        first: z.boolean(),
        tracks: z
          .array(
            z.strictObject({
              id: trackId,
              category,
              work: z.string().trim().min(1).max(TEXT_MAX_LENGTH),
              title: z.string().trim().max(TEXT_MAX_LENGTH),
              /** Already heard this evening: only drawn again when nothing else is left. */
              heard: z.boolean(),
            }),
          )
          .max(TRACKS_PER_MESSAGE),
      }),
    },
    /** Setup, presenter: keeps a category in the game, or leaves it out. */
    category: { payload: z.strictObject({ name: category, enabled: z.boolean() }) },
    /** Setup, presenter: draws the tracks and starts. */
    start: { payload: nothing },

    /** Television: whether it can play the current track. */
    sound: {
      payload: z.strictObject({ track: trackId, status: z.enum(['ready', 'folder', 'broken']) }),
    },

    /** Presenter: the music. */
    play: { payload: nothing },
    pause: { payload: nothing },
    resume: { payload: nothing },
    replay: { payload: nothing },
    /** Presenter: replaces the current track, not played yet, by another one. */
    swap: { payload: nothing },

    /** Players. `round` refuses a press meant for the previous track. */
    buzz: { payload: z.strictObject({ round: z.number().int().min(1).max(1000) }) },

    /** Presenter: the answer given aloud. `cancel`: the buzz does not count. */
    judge: { payload: z.strictObject({ verdict: z.enum(['full', 'work', 'wrong', 'cancel']) }) },
    /** Presenter: gives the answer, nobody found it. */
    reveal: { payload: nothing },
    next: { payload: nothing },
    /** Presenter: fixes a score by hand. */
    adjust: {
      payload: z.strictObject({
        side: z.string().min(1).max(64),
        delta: z.union([z.literal(1), z.literal(-1)]),
      }),
    },
    /** Presenter: straight to the podium; from the podium, back to the lobby. */
    finish: { payload: nothing },
  },
  errors: [
    'ROLE_TAKEN',
    'NOT_PRESENTER',
    'NOT_TELEVISION',
    'NOT_A_PLAYER',
    'NO_TEAMS',
    'NO_TRACKS',
    'TOO_MANY_TRACKS',
    'TEAMS_EMPTY',
    'TELEVISION_NOT_READY',
    'NOT_NOW',
    'TOO_LATE',
    'LOCKED_OUT',
  ],
});

export type BlindTestContract = typeof blindTestContract;

export type BlindTestRole = 'presenter' | 'tv' | 'player';

export interface Member {
  id: string;
  nickname: string;
}

/** Who scores together: a team, or a player alone. */
export interface Side {
  id: string;
  name: string;
  /** Index of its colour, unique in the game. */
  color: number;
  members: Member[];
  score: number;
}

export interface Answer {
  work: string;
  /** '' when the file name gave none. */
  title: string;
}

/** `loading`: the television has not answered yet; `folder`: it lost its music (page reloaded). */
export type SoundStatus = 'loading' | 'ready' | 'folder' | 'broken';

/** The music, as decided by the server; times are server times (ms). */
export interface Music {
  /** `over`: the listening time is over, the buzzers still work. */
  status: 'stopped' | 'running' | 'paused' | 'over';
  /** Position in the extract at `since` (running), or where it stopped. */
  positionMs: number;
  since: number;
  /** End of the listening time while running; null: no limit (once the answer is given). */
  endsAt: number | null;
}

interface Common {
  role: BlindTestRole;
  /** False while its holder is away; null: nobody has the role. */
  presenter: { name: string; connected: boolean } | null;
  tv: { connected: boolean } | null;
  sides: Side[];
}

interface Round extends Common {
  /** 1-based. */
  round: number;
  total: number;
  category: string;
  sound: SoundStatus;
  music: Music;
  /** Sides that answered wrong on this track. */
  locked: string[];
  bonus: boolean;
  /** Television only: the track to play. */
  track: string | null;
  /** Presenter only, until the reveal. */
  answer: Answer | null;
}

export interface Found {
  side: string;
  player: Member;
  points: number;
}

export type BlindTestView =
  | (Common & {
      phase: 'setup';
      /** 0: everyone for themselves. */
      teams: number;
      /** Tracks asked for in the settings; fewer are played when the list is shorter. */
      wanted: number;
      categories: { name: string; count: number; fresh: number; enabled: boolean }[];
    })
  | (Round & { phase: 'ready' })
  | (Round & { phase: 'playing' })
  | (Round & { phase: 'buzzed'; by: Member; side: string; answerBy: number })
  | (Round & { phase: 'reveal'; answer: Answer; found: Found | null })
  | (Common & { phase: 'podium'; ranking: (Side & { rank: number })[]; played: number });
