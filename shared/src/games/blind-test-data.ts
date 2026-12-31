// Data of the blind test shown by the client too: no zod here, the client imports this file.

/** Most tracks in one message (which also has to stay under 16 KB), and most tracks in all. */
export const TRACKS_PER_MESSAGE = 60;
export const MAX_TRACKS = 600;

export const CATEGORY_MAX_LENGTH = 40;
export const TEXT_MAX_LENGTH = 100;

/** Time to answer after a buzz: shown to everybody, but the presenter decides. */
export const ANSWER_MS = 10_000;

export const TEAM_NAMES: readonly string[] = ['Rouges', 'Bleus', 'Verts', 'Jaunes'];

/** Points of an answer: the work alone, or the work and the exact title. */
export const WORK_POINTS = 1;
export const FULL_POINTS = 2;
