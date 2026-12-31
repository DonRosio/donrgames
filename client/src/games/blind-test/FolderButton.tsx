import { useRef, useState } from 'react';
import { resumeAudio } from '../../core/media/audio.ts';
import { openFolder } from './library.ts';
import { songs } from './look.ts';
import styles from './blind-test.module.css';

/** Chooses the folder of music on this computer. Nothing is uploaded. */
export function FolderButton({ primary, onOpen }: { primary?: boolean; onOpen?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className={styles.folder}>
      <button
        type="button"
        className={primary ? `btn btn-primary ${styles.big}` : 'btn'}
        onClick={() => {
          // This click is also what allows the page to make sound.
          void resumeAudio().catch(() => {});
          input.current?.click();
        }}
      >
        {primary ? 'Choisir le dossier de musiques' : 'Changer de dossier'}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        // Chrome says "upload" in its confirmation; the files are only read by this page.
        {...{ webkitdirectory: '' }}
        onChange={(event) => {
          const count = openFolder(event.target.files ?? []);
          event.target.value = '';
          setNote(
            count === 0
              ? 'Aucune musique dans ce dossier (MP3, M4A, OGG, FLAC ou WAV).'
              : `${songs(count)} trouvé${count > 1 ? 's' : ''}.`,
          );
          if (count > 0) onOpen?.();
        }}
      />
      {note && <p role="status">{note}</p>}
      {primary && (
        <p className={styles.hint}>
          Le navigateur parlera d'« importer » les fichiers : ils ne quittent pas ce PC.
        </p>
      )}
    </div>
  );
}
