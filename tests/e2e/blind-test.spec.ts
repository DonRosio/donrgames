import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { closeAll, createRoom, joinRoom, openPlayer, startGame } from './helpers.ts';
import type { Player } from './helpers.ts';

let players: Player[] = [];

test.afterEach(async () => {
  for (const player of players) expect(player.errors, player.name).toEqual([]);
  await closeAll(players);
  players = [];
});

/** A steady note, as an uncompressed file that any browser plays. */
function note(frequency: number, seconds: number): Buffer {
  const rate = 8_000;
  const samples = rate * seconds;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    wav.writeInt16LE(
      Math.round(9_000 * Math.sin((2 * Math.PI * frequency * i) / rate)),
      44 + i * 2,
    );
  }
  return wav;
}

const MUSIC = {
  'Films/Interstellar - Cornfield Chase.wav': note(330, 20),
  'Animés/Naruto Shippuden - Blue Bird @5.wav': note(440, 20),
  'Films/cover.jpg': Buffer.from('not music'),
};

test('a full blind test: the television plays, two phones buzz, the presenter judges', async ({
  browser,
}, testInfo) => {
  const folder = testInfo.outputPath('Blind test');
  for (const [path, bytes] of Object.entries(MUSIC)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), bytes);
  }

  players = await Promise.all(
    ['Vincent', 'Salon', 'Alice', 'Bob'].map((name) => openPlayer(browser, name)),
  );
  const [presenter, tv, alice, bob] = players as [Player, Player, Player, Player];
  const remote = (name: string | RegExp) => presenter.page.getByRole('button', { name });
  const buzzer = (player: Player) => player.page.getByRole('button', { name: 'BUZZ' });
  const code = await createRoom(presenter, 'Blind test');
  for (const player of [tv, alice, bob]) await joinRoom(player, code);
  // The room can be joined by filming the television.
  await expect(tv.page.getByText('Filme ce code avec ton téléphone')).toBeVisible();
  await presenter.page.getByLabel('Nombre de morceaux').fill('2');
  await startGame(presenter);

  // Setup: one of the screens becomes the television and opens the folder of its computer.
  await expect(remote('Commencer')).toBeDisabled();
  await tv.page.getByRole('button', { name: 'C’est la télé' }).click();
  await tv.page.locator('input[type=file]').setInputFiles(folder);
  await expect(tv.page.getByText('2 morceaux trouvés.')).toBeVisible();
  await remote('Commencer').click();

  // Only the presenter reads the answer.
  const answer = presenter.page.getByRole('region', { name: 'Réponse' });
  await expect(answer).toContainText(/Interstellar|Naruto Shippuden/);
  const first = (await answer.locator('strong').textContent())!;
  const second = first === 'Interstellar' ? 'Naruto Shippuden' : 'Interstellar';
  const hidden = async () => {
    for (const { page } of [tv, alice, bob]) await expect(page.getByText(first)).toHaveCount(0);
  };
  await expect(alice.page.getByRole('button', { name: 'BUZZ' })).toHaveCount(0);
  await remote('Lancer la musique').click();
  await expect(tv.page.getByText('Buzzez !')).toBeVisible();
  await hidden();

  // Alice buzzes and is wrong: she is out for this track, and the music goes on for Bob.
  await buzzer(alice).click();
  await expect(tv.page.getByText('répond')).toBeVisible();
  await expect(bob.page.getByText('Alice répond.')).toBeVisible();
  await remote('Faux').click();
  await expect(alice.page.getByText('Raté')).toBeVisible();
  await expect(tv.page.getByText('Buzzez !')).toBeVisible();
  await hidden();

  // Bob finds the work and the title.
  await buzzer(bob).click();
  await remote(/^Œuvre \+ titre/).click();
  await expect(tv.page.getByText(first)).toBeVisible();
  await expect(tv.page.getByText('Bob +2')).toBeVisible();
  await expect(alice.page.getByText(first)).toBeVisible();
  await expect(bob.page.getByText('2 points')).toBeVisible();

  // The television is reloaded by mistake: its folder is asked for again, and the game goes on.
  await remote('Morceau suivant').click();
  await expect(answer).toContainText(second);
  await expect(remote('Lancer la musique')).toBeEnabled();
  tv.page.once('dialog', (dialog) => void dialog.accept());
  await tv.page.reload();
  await expect(presenter.page.getByText('La télé a perdu ses musiques')).toBeVisible();
  await expect(remote('Lancer la musique')).toBeDisabled();
  await tv.page.locator('input[type=file]').setInputFiles(folder);
  await remote('Lancer la musique').click();
  await buzzer(alice).click();
  await remote(/^Œuvre seule/).click();
  await expect(tv.page.getByText('Alice +1')).toBeVisible();

  // Podium, on every screen.
  await remote('Voir le podium').click();
  for (const { page } of players) {
    await expect(page.getByRole('heading', { name: 'Podium' })).toBeVisible();
  }
  await remote('Retour au salon').click();

  // Second game: the television takes its place again by itself, with its music.
  await startGame(presenter);
  await expect(remote('Commencer')).toBeEnabled();
  await expect(presenter.page.getByText('0 sur 2 pas encore entendus ce soir')).toBeVisible();
});
