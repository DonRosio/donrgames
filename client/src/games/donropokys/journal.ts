import type { GameEvent, MoneyReason, TableView } from '@mini-jeux/shared/games/donropokys';
import { HOTEL } from '@mini-jeux/shared/games/donropokys-board';
import { formatMoney, nameOf } from './look.ts';

export interface JournalLine {
  seq: number;
  text: string;
  /** Player the line is about, for its colour. */
  player: string | null;
}

const RECEIVED: Partial<Record<MoneyReason, string>> = {
  go: 'touche son salaire',
  card: 'reçoit',
  parking: 'ramasse la cagnotte du parc',
  sell: 'revend une construction',
  mortgage: 'hypothèque',
};
const PAID: Partial<Record<MoneyReason, string>> = {
  tax: 'paie une taxe',
  card: 'paie',
  bail: 'paie sa caution',
  redeem: 'lève une hypothèque',
  interest: 'paie les intérêts des hypothèques reçues',
};

/** One line of the journal, or null for what the board already shows well enough. */
export function describe(event: GameEvent, view: TableView): JournalLine | null {
  const name = (id: string | null) => nameOf(view, id);
  const place = (index: number) => view.board.spaces[index]?.name ?? '?';
  const money = (amount: number) => formatMoney(amount, view.board.currency);
  const line = (player: string | null, text: string) => ({ seq: event.seq, player, text });
  switch (event.type) {
    case 'roll': {
      const [a, b] = event.dice;
      if (event.order) return line(event.player, `${name(event.player)} tire ${a + b}`);
      return line(
        event.player,
        `${name(event.player)} fait ${a + b}${a === b ? ` (double ${a})` : ''}`,
      );
    }
    case 'order':
      return line(null, `Ordre de jeu : ${event.players.map(name).join(', ')}`);
    case 'jail':
      return line(event.player, `${name(event.player)} va en prison`);
    case 'free': {
      const how = { double: 'grâce à un double', bail: 'sous caution', card: 'grâce à sa carte' };
      return line(event.player, `${name(event.player)} sort ${how[event.how]}`);
    }
    case 'money': {
      const { from, to, amount, reason, space } = event;
      const where = space === undefined ? '' : ` (${place(space)})`;
      if (from !== null && to !== null) {
        if (reason === 'bankruptcy') return line(to, `${name(to)} récupère ${money(amount)}`);
        const verb = reason === 'rent' ? 'paie un loyer de' : 'donne';
        return line(from, `${name(from)} ${verb} ${money(amount)} à ${name(to)}`);
      }
      if (from !== null) {
        if (reason === 'buy') return line(from, `${name(from)} achète ${where.slice(2, -1)}`);
        if (reason === 'auction') {
          return line(
            from,
            `${name(from)} remporte ${where.slice(2, -1)} aux enchères : ${money(amount)}`,
          );
        }
        const what = PAID[reason];
        return what ? line(from, `${name(from)} ${what} : ${money(amount)}${where}`) : null;
      }
      const what = RECEIVED[reason];
      return what && to ? line(to, `${name(to)} ${what} : ${money(amount)}${where}`) : null;
    }
    case 'houses': {
      const owner = view.deeds[event.space]?.owner ?? null;
      if (!event.built) return null;
      const what = event.houses === HOTEL ? 'un hôtel' : 'une maison';
      return line(owner, `${name(owner)} construit ${what} (${place(event.space)})`);
    }
    case 'card':
      return line(event.player, `${name(event.player)} pioche : « ${event.text} »`);
    case 'unsold':
      return line(null, `Personne ne veut de ${place(event.space)}`);
    case 'offer': {
      const what = event.counter ? 'fait une contre-offre à' : 'propose un échange à';
      return line(event.from, `${name(event.from)} ${what} ${name(event.to)}`);
    }
    case 'refusal':
      return line(event.player, `${name(event.player)} ne veut pas de l’échange`);
    case 'trade':
      return line(event.from, `${name(event.from)} et ${name(event.to)} font affaire`);
    case 'bankrupt':
      return line(event.player, `${name(event.player)} est en faillite`);
    default:
      return null;
  }
}
