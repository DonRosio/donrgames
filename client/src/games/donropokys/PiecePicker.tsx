import { PIECES } from '@mini-jeux/shared/games/donropokys';
import type { DonropokysView, Piece } from '@mini-jeux/shared/games/donropokys';
import type { TableAct } from './TableScreen.tsx';
import { PIECE_NAMES } from './look.ts';
import styles from './donropokys.module.css';

export type Portraits = Record<Piece, string>;

/** Every design of piece; those of the others cannot be taken. */
export function PiecePicker({
  view,
  me,
  portraits,
  run,
  onClose,
}: {
  view: DonropokysView;
  me: string;
  portraits: Portraits | null;
  run: TableAct;
  onClose?: () => void;
}) {
  return (
    <section className={styles.pieces} aria-label="Choisis ton pion">
      <header className={styles.panelHead}>
        <h2>Choisis ton pion</h2>
        {onClose && (
          <button type="button" className={styles.close} onClick={onClose} aria-label="Fermer">
            ×
          </button>
        )}
      </header>
      <div className={styles.pieceGrid}>
        {PIECES.map((piece) => {
          const owner = view.players.find((player) => player.piece === piece);
          const mine = owner?.id === me;
          return (
            <button
              key={piece}
              type="button"
              aria-pressed={mine}
              disabled={owner !== undefined && !mine}
              title={owner && !mine ? `Pion de ${owner.nickname}` : undefined}
              onClick={() => void run('piece', { piece })}
            >
              {portraits && <img src={portraits[piece]} alt="" />}
              {PIECE_NAMES[piece]}
            </button>
          );
        })}
      </div>
    </section>
  );
}
