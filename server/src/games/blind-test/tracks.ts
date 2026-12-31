/** What the name of a music file says about it. */
export interface TrackInfo {
  category: string;
  work: string;
  title: string;
  /** Where the extract starts ("@45" or "@1m20" at the end of the name). */
  startMs: number;
}

const START = /\s*@\s*(?:(\d{1,3})\s*(?:m|min|:|')\s*)?(\d{1,4})?\s*s?\s*$/i;

const clean = (text: string) => text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * "Animés/Naruto Shippuden - Blue Bird @45": the folder is the category, what comes before
 * " - " is the work to find, what comes after is the title (optional). Null without a work.
 */
export function readTrack(path: string): TrackInfo | null {
  const parts = path.split('/');
  let name = parts.pop() ?? '';
  let startMs = 0;
  const start = START.exec(name);
  if (start && (start[1] !== undefined || start[2] !== undefined)) {
    startMs = (Number(start[1] ?? 0) * 60 + Number(start[2] ?? 0)) * 1000;
    name = name.slice(0, start.index);
  }
  // Left by the usual download tools: "… [dQw4w9WgXcQ]".
  name = name.replace(/\s*\[[\w-]{11}\]\s*$/, '');
  // "03 - Interstellar - Cornfield Chase", but not "24 - Main Theme".
  const numbered = /^\d{1,3}\s*[-.)]\s+(.+)$/.exec(name);
  if (numbered && / [-–] /.test(numbered[1]!)) name = numbered[1]!;

  const [first = '', ...rest] = name.split(/\s+[-–]\s+/);
  const work = clean(first);
  if (work === '') return null;
  return {
    category: clean(parts[0] ?? '') || 'Musiques',
    work,
    title: clean(rest.join(' - ')),
    startMs,
  };
}
