import {
  isProperty,
  mortgageValue,
  ownsGroup,
  redeemCost,
} from '@mini-jeux/shared/games/donropokys-board';
import type { DonropokysView } from '@mini-jeux/shared/games/donropokys';
import type { TableAct } from './TableScreen.tsx';
import { Icon } from './Icon.tsx';
import { utilityIcon } from './icons.ts';
import { colorOf, formatMoney, inkOn, nameOf } from './look.ts';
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
        <div className={styles.titleDeed}>
          <header className={styles.deedPicture}>
            {space.kind === 'card' &&
              (space.deck === 'chest' ? <Icon name="chest" /> : <b className={styles.mark}>?</b>)}
            <h3>{space.name}</h3>
          </header>
          <p className={styles.deedNote}>{aboutSpace(view, index)}</p>
        </div>
      </article>
    );
  }
  const complete = ownsGroup(board, deeds, index);
  const houses = deed?.houses ?? 0;
  const owned = deed?.owner ?? null;
  return (
    <article className={styles.deed}>
      <div className={styles.titleDeed}>
        {space.kind === 'street' ? (
          <header
            className={styles.deedHead}
            style={{
              background: board.groups[space.group]!.color,
              color: inkOn(board.groups[space.group]!.color),
            }}
          >
            <span>Titre de propriété</span>
            <h3>{space.name}</h3>
          </header>
        ) : (
          <header className={styles.deedPicture}>
            <Icon name={space.kind === 'station' ? 'train' : utilityIcon(space.name)} />
            <h3>{space.name}</h3>
          </header>
        )}
        <table className={styles.rents}>
          <caption>Loyers</caption>
          <tbody>
            {rentsOf(view, index).map(({ label, value, active }) => (
              <tr key={label} className={active ? styles.activeRent : undefined}>
                <th scope="row">{label}</th>
                <td>{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className={styles.deedCosts}>
          <dt>Prix d’achat</dt>
          <dd>{money(space.price)}</dd>
          {space.kind === 'street' && (
            <>
              <dt>Une maison</dt>
              <dd>{money(space.house)}</dd>
              <dt>Un hôtel</dt>
              <dd>{money(space.house)} + 4 maisons</dd>
            </>
          )}
          <dt>Hypothèque</dt>
          <dd>{money(mortgageValue(space))}</dd>
        </dl>
      </div>
      <p className={styles.deedOwner}>
        {owned === null ? (
          'À vendre'
        ) : (
          <>
            <i style={colorVars({ '--player': colorOf(view, owned) })} className={styles.dot} />
            {nameOf(view, owned)}
            {deed?.mortgaged && ' · hypothéqué, aucun loyer'}
            {!deed?.mortgaged && complete && houses === 0 && ' · couleur complète'}
          </>
        )}
      </p>
    </article>
  );
}

interface Rent {
  label: string;
  value: string;
  /** What a visitor pays now. */
  active: boolean;
}

function rentsOf({ board, deeds }: DonropokysView, index: number): Rent[] {
  const space = board.spaces[index]!;
  const deed = deeds[index];
  const owned = deed?.owner ?? null;
  const due = owned !== null && !deed?.mortgaged;
  const money = (amount: number) => formatMoney(amount, board.currency);
  if (space.kind === 'street') {
    const houses = deed?.houses ?? 0;
    const complete = ownsGroup(board, deeds, index);
    const [bare, ...built] = space.rents;
    return [
      { label: 'Loyer', value: money(bare!), active: due && houses === 0 && !complete },
      {
        label: 'Couleur complète',
        value: money(bare! * 2),
        active: due && houses === 0 && complete,
      },
      ...built.map((rent, i) => ({
        label: i === 4 ? 'Avec un HÔTEL' : `Avec ${i + 1} maison${i > 0 ? 's' : ''}`,
        value: money(rent),
        active: due && houses === i + 1,
      })),
    ];
  }
  const same = board.spaces.filter(
    (other, i) => other.kind === space.kind && owned !== null && deeds[i]?.owner === owned,
  ).length;
  if (space.kind === 'station') {
    return board.stationRents.map((rent, i) => ({
      label: i === 0 ? 'Loyer' : `Avec ${i + 1} gares`,
      value: money(rent),
      active: due && same === i + 1,
    }));
  }
  return board.utilityFactors.map((factor, i) => ({
    label: `Avec ${i + 1} compagnie${i > 0 ? 's' : ''}`,
    value: `${factor} × les dés`,
    active: due && same === i + 1,
  }));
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
      return `En simple visite, rien ne se passe. En prison : un double, ${money(board.bail)} de caution ou une carte pour sortir.`;
    case 'parking':
      return options.parkingPot
        ? `Celui qui s’y arrête ramasse la cagnotte : ${money(pot)}.`
        : 'Une pause au soleil. Rien ne se passe.';
    case 'police':
      return 'Direction la prison, sans passer par la case départ.';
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
