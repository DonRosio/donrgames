import { expect, test } from '@playwright/test';
import { E2E_GAME_PASSWORD } from './env.ts';
import { closeAll, createRoom, joinRoom, openPlayer, startGame } from './helpers.ts';
import type { Player } from './helpers.ts';

let players: Player[] = [];

test.afterEach(async () => {
  for (const player of players) expect(player.errors, player.name).toEqual([]);
  await closeAll(players);
  players = [];
});

test('a full blind test: the television plays, two phones buzz, the presenter judges', async ({
  browser,
}) => {
  players = await Promise.all(
    ['Vincent', 'Salon', 'Alice', 'Bob'].map((name) => openPlayer(browser, name)),
  );
  const [presenter, tv, alice, bob] = players as [Player, Player, Player, Player];
  const remote = (name: string | RegExp) => presenter.page.getByRole('button', { name });
  const buzzer = (player: Player) => player.page.getByRole('button', { name: 'BUZZ' });
  // Only the presenter needs the password: the code of the room is enough for the others.
  const code = await createRoom(presenter, 'Blind test', E2E_GAME_PASSWORD);
  for (const player of [tv, alice, bob]) await joinRoom(player, code);
  // The room can be joined by filming the television.
  await expect(tv.page.getByText('Filme ce code avec ton téléphone')).toBeVisible();
  await presenter.page.getByLabel('Nombre de morceaux').fill('2');
  await startGame(presenter);

  // Setup: the presenter chooses the television among the devices.
  await expect(remote('Commencer')).toBeDisabled();
  await expect(
    alice.page.getByText('Vincent présente et choisit l’écran de la télé.'),
  ).toBeVisible();
  await remote('Salon').click();
  await expect(tv.page.getByText('Vincent lance la première musique')).toBeVisible();
  await expect(presenter.page.getByRole('group', { name: 'Catégories' })).toContainText('Films');
  await remote('Commencer').click();

  // Only the presenter reads the answer.
  const answer = presenter.page.getByRole('region', { name: 'Réponse' });
  await expect(answer).toContainText(/Interstellar|Naruto Shippuden/);
  const first = (await answer.locator('strong').textContent())!;
  const second = first === 'Interstellar' ? 'Naruto Shippuden' : 'Interstellar';
  const hidden = async () => {
    for (const { page } of [tv, alice, bob]) {
      await expect(page.getByText(first)).toHaveCount(0);
      // A category would be a hint.
      await expect(page.getByText(/Films|Animés/)).toHaveCount(0);
    }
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

  // The television is reloaded by mistake: it downloads its track again, and the game goes on.
  await remote('Morceau suivant').click();
  await expect(answer).toContainText(second);
  await expect(remote('Lancer la musique')).toBeEnabled();
  tv.page.once('dialog', (dialog) => void dialog.accept());
  await tv.page.reload();
  await expect(tv.page.getByText('Prêts ?')).toBeVisible();
  await remote('Lancer la musique').click();
  await expect(tv.page.getByText('Buzzez !')).toBeVisible();
  await buzzer(alice).click();
  await remote(/^Œuvre seule/).click();
  await expect(tv.page.getByText('Alice +1')).toBeVisible();

  // Podium, on every screen.
  await remote('Voir le podium').click();
  for (const { page } of players) {
    await expect(page.getByRole('heading', { name: 'Podium' })).toBeVisible();
  }
  await remote('Retour au salon').click();

  // Second game: the same television is chosen again by itself.
  await startGame(presenter);
  await expect(remote('Commencer')).toBeEnabled();
  await expect(presenter.page.getByText('0 sur 2 pas encore entendus ce soir')).toBeVisible();
});
