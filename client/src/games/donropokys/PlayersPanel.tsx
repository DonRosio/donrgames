import { isProperty } from '@mini-jeux/shared/games/donropokys-board';
import type { DonropokysView } from '@mini-jeux/shared/games/donropokys';
import type { RoomView } from '@mini-jeux/shared';
import type { Shown } from './director.ts';
import { colorVars } from './css-vars.ts';
import type { Portraits } from './PiecePicker.tsx';
import { PIECE_NAMES, colorOf, formatMoney } from './look.ts';
import styles from './donropokys.module.css';

/** Everybody around the table: cash, properties, whose turn it is. */
export function PlayersPanel({
  view,
  shown,
  room,
  me,
  portraits,
  onSelect,
}: {
  view: DonropokysView;
  shown: Shown;
  room: RoomView;
  me: string;
  portraits: Portraits | null;
  onSelect: (id: string) => void;
}) {
  const { board, deeds } = view;
  return (
    <ul className={styles.players} aria-label="Joueurs">
      {shown.players.map((id) => {
        const player = view.players.find((candidate) => candidate.id === id)!;
        const rolls = shown.order?.[id];
        const piece = PIECE_NAMES[player.piece];
        const connected = room.players.find((other) => other.id === player.id)?.connected ?? false;
        const owned = deeds.flatMap((deed, index) => (deed?.owner === player.id ? [index] : []));
        const classes = [
          styles.player,
          shown.current === player.id && !player.bankrupt && styles.playing,
          player.bankrupt && styles.ruined,
        ];
        return (
          <li key={player.id}>
            <button
              type="button"
              style={colorVars({ '--player': colorOf(view, player.id) })}
              className={classes.filter(Boolean).join(' ')}
              onClick={() => onSelect(player.id)}
              title={`${player.nickname} (${piece}) : voir ses biens`}
            >
              <span className={styles.playerName}>
                {portraits ? (
                  <img src={portraits[player.piece]} alt="" className={styles.portrait} />
                ) : (
                  <i className={styles.dot} />
                )}
                <b>{player.nickname}</b>
                {player.id === me && <small>toi</small>}
              </span>
              <span className={styles.cash}>
                {player.bankrupt
                  ? 'Faillite'
                  : shown.order
                    ? rolls?.length
                      ? `Dés : ${rolls.join(' puis ')}`
                      : '…'
                    : formatMoney(shown.cash[player.id] ?? player.cash, board.currency)}
              </span>
              <span className={styles.playerInfo}>
                {piece}
                {player.jail !== null && ' · en prison'}
                {player.jailCards > 0 && ` · carte de sortie${player.jailCards > 1 ? ' ×2' : ''}`}
                {!connected && !player.bankrupt && ' · déconnecté·e'}
              </span>
              {owned.length > 0 && (
                <span className={styles.chips} aria-label={`${owned.length} propriétés`}>
                  {owned.map((index) => {
                    const space = board.spaces[index];
                    if (!isProperty(space)) return null;
                    const group = space.kind === 'street' ? board.groups[space.group]! : null;
                    return (
                      <i
                        key={index}
                        style={colorVars({ '--group': group?.color ?? '#dfe5f2' })}
                        className={deeds[index]?.mortgaged ? styles.chipOff : undefined}
                      />
                    );
                  })}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
