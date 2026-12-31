import type { BlindTestContract, BlindTestView } from '@mini-jeux/shared/games/blind-test';
import { defineClientGame } from '../../core/game-host/client-game.ts';
import { LobbyPanel } from './LobbyPanel.tsx';
import { PodiumScreen } from './PodiumScreen.tsx';
import { RoundScreen } from './RoundScreen.tsx';
import { SetupScreen } from './SetupScreen.tsx';

export const blindTestClient = defineClientGame<BlindTestContract, BlindTestView>({
  id: 'blind-test',
  immersive: true,
  lobbyPanel: LobbyPanel,
  // The same component for a whole track: the music and the record go on from phase to phase.
  screens: {
    setup: SetupScreen,
    ready: RoundScreen,
    playing: RoundScreen,
    buzzed: RoundScreen,
    reveal: RoundScreen,
    podium: PodiumScreen,
  },
  errorMessages: {
    ROLE_TAKEN: 'Quelqu’un d’autre présente déjà.',
    NOT_PRESENTER: 'Seul le présentateur peut faire ça.',
    UNKNOWN_DEVICE: 'Cet appareil n’est plus dans la partie.',
    NOT_TELEVISION: 'Seule la télé peut faire ça.',
    NOT_A_PLAYER: 'Cet appareil n’est pas un buzzer.',
    NO_TEAMS: 'Cette équipe n’existe pas.',
    NO_TRACKS: 'Il n’y a pas de musique à jouer.',
    TEAMS_EMPTY: 'Il manque des joueurs.',
    TELEVISION_NOT_READY: 'La télé n’est pas prête.',
    NOT_NOW: 'Pas maintenant.',
    TOO_LATE: 'Trop tard, ce morceau est passé.',
    LOCKED_OUT: 'Tu as déjà répondu à ce morceau.',
  },
});
