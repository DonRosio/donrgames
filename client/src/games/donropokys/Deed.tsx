import {
  isProperty,
  mortgageValue,
  ownsGroup,
  redeemCost,
} from '@mini-jeux/shared/games/donropokys-board';
import type { DonropokysView } from '@mini-jeux/shared/games/donropokys';
import type { TableAct } from './TableScreen.tsx';
import { formatMoney, lookOf, nameOf } from './look.ts';
import { colorVars } from './css-vars.ts';
import styles from './donropokys.module.css';

/** Title deed of a property (or a few words about the other spaces). */
export function Deed({ view, index }: { view: DonropokysView; index: number }) {
  const { board, deeds } = view;
  const space = board.spaces[index]!;
  const deed = deeds[index];
  const money = (amount: number) => formatMoney(amount, board.currency);
  if (!isProperty(space)) {
    return (
      <article className={styles.deed}>
        <h3 className={styles.deedTitle}>{space.name}</h3>
        <p className={styles.deedNote}>{aboutSpace(view, index)}</p>
      </article>
    );
  }
  const group = space.kind === 'street' ? board.groups[space.group] : undefined;
  const complete = ownsGroup(board, deeds, index);
  const houses = deed?.houses ?? 0;
  const owned = deed?.owner ?? null;
  const same = board.spaces.filter(
    (other, i) => other.kind === space.kind && owned !== null && deeds[i]?.owner === owned,
  ).length;
  const rows: { label: string; value: string; active: boolean }[] =
    space.kind === 'street'
      ? [
          { label: 'Terrain nu', value: money(space.rents[0]!), active: houses === 0 && !complete },
          {
            label: 'Groupe complet',
            value: money(space.rents[0]! * 2),
            active: houses === 0 && complete,
          },
          ...space.rents.slice(1).map((rent, i) => ({
            label: i === 4 ? 'Hôtel' : `${i + 1} maison${i > 0 ? 's' : ''}`,
            value: money(rent),
            active: houses === i + 1,
          })),
        ]
      : space.kind === 'station'
        ? board.stationRents.map((rent, i) => ({
            label: `${i + 1} gare${i > 0 ? 's' : ''}`,
            value: money(rent),
            active: same === i + 1,
          }))
        : board.utilityFactors.map((factor, i) => ({
            label: `${i + 1} compagnie${i > 0 ? 's' : ''}`,
            value: `${factor} × les dés`,
            active: same === i + 1,
          }));
  return (
    <article className={styles.deed} style={colorVars({ '--group': group?.color ?? '#2b3350' })}>
      <header className={styles.deedHead}>
        <span>{group?.name ?? (space.kind === 'station' ? 'Gare' : 'Compagnie')}</span>
        <h3 className={styles.deedTitle}>{space.name}</h3>
      </header>
      <table className={styles.rents}>
        <caption>Loyers</caption>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className={owned && row.active ? styles.activeRent : undefined}>
              <th scope="row">{row.label}</th>
              <td>{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.deedNote}>
        Prix {money(space.price)}
        {space.kind === 'street' && ` · maison ou hôtel ${money(space.house)}`} · hypothèque{' '}
        {money(mortgageValue(space))}
      </p>
      <p className={styles.deedOwner}>
        {owned === null ? (
          'À vendre'
        ) : (
          <>
            <i
              style={colorVars({ '--player': lookOf(view, owned).color })}
              className={styles.dot}
            />
            {nameOf(view, owned)}
            {deed?.mortgaged && ' · hypothéqué, aucun loyer'}
          </>
        )}
      </p>
    </article>
  );
}

function aboutSpace(view: DonropokysView, index: number): string {
  const { board, options, pot } = view;
  const space = board.spaces[index]!;
  const money = (amount: number) => formatMoney(amount, board.currency);
  switch (space.kind) {
    case 'go':
      return options.doubleGo
        ? `${money(board.salary)} au passage, ${money(board.salary * 2)} en tombant pile dessus.`
        : `${money(board.salary)} à chaque passage.`;
    case 'jail':
      return `En simple visite, rien ne se passe. En garde à vue : un double, ${money(board.bail)} de caution ou une carte pour sortir.`;
    case 'parking':
      return options.parkingPot
        ? `Celui qui s’y arrête ramasse la cagnotte : ${money(pot)}.`
        : 'Une pause au soleil. Rien ne se passe.';
    case 'police':
      return 'Direction la garde à vue, sans passer par la case départ.';
    case 'tax':
      return `À payer en s’y arrêtant : ${money(space.amount)}.`;
    case 'card':
      return `Pioche une carte « ${board.decks[space.deck].name} ».`;
    default:
      return '';
  }
}

/** Build, sell, mortgage: what the viewer can do with this property. */
export function ManageButtons({
  view,
  index,
  run,
}: {
  view: DonropokysView;
  index: number;
  run: TableAct;
}) {
  const space = view.board.spaces[index];
  if (view.phase !== 'playing' || !isProperty(space)) return null;
  const { manage, board } = view;
  const money = (amount: number) => formatMoney(amount, board.currency);
  const hotel = view.deeds[index]?.houses === 4;
  return (
    <div className={styles.manage}>
      {space.kind === 'street' && manage.build.includes(index) && (
        <button
          type="button"
          className="btn btn-primary btn-small"
          onClick={() => run('build', { space: index })}
        >
          Construire {hotel ? 'un hôtel' : 'une maison'} (−{money(space.house)})
        </button>
      )}
      {space.kind === 'street' && manage.sell.includes(index) && (
        <button
          type="button"
          className="btn btn-small"
          onClick={() => run('sell', { space: index })}
        >
          Revendre {view.deeds[index]?.houses === 5 ? 'l’hôtel' : 'une maison'} (+
          {money(Math.floor(space.house / 2))})
        </button>
      )}
      {manage.mortgage.includes(index) && (
        <button
          type="button"
          className="btn btn-small"
          onClick={() => run('mortgage', { space: index })}
        >
          Hypothéquer (+{money(mortgageValue(space))})
        </button>
      )}
      {manage.redeem.includes(index) && (
        <button
          type="button"
          className="btn btn-small"
          onClick={() => run('redeem', { space: index })}
        >
          Lever l’hypothèque (−{money(redeemCost(space))})
        </button>
      )}
    </div>
  );
}
