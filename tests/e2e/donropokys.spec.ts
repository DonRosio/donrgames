import { expect, test } from '@playwright/test';
import { E2E_GAME_PASSWORD } from './env.ts';
import { closeAll, openPlayer, startGame } from './helpers.ts';
import type { Player } from './helpers.ts';

let players: Player[] = [];

test.afterEach(async () => {
  for (const player of players) {
    // The two refused passwords of this test show up as failed requests in the console.
    const errors = player.errors.filter((error) => !/status of 40[13]/.test(error));
    expect(errors, player.name).toEqual([]);
  }
  await closeAll(players);
  players = [];
});

/** Does what the table asks this player, if anything; returns the button used. */
async function playOnce({ page }: Player): Promise<string | null> {
  for (const name of [
    /^C’est parti/,
    /^Acheter/,
    /^Finir mon tour/,
    /^Lancer les dés/,
    /^Mettre aux/,
  ]) {
    const button = page.getByRole('button', { name });
    if (!(await button.isVisible())) continue;
    const label = await button.innerText();
    // The table may change under the click (timer of a card…): just look again.
    const clicked = await button.click({ timeout: 2_000 }).then(
      () => true,
      () => false,
    );
    return clicked ? label : null;
  }
  return null;
}

test('Donropokys: the password, a few turns on the 3D board, a trade and the ranking', async ({
  browser,
}) => {
  players = await Promise.all(['Alice', 'Bob'].map((name) => openPlayer(browser, name)));
  const [alice, bob] = players as [Player, Player];

  // Creating takes the password.
  await alice.page.goto('/');
  await alice.page.getByLabel('Ton pseudo').fill('Alice');
  await alice.page.getByRole('radio', { name: /Donropokys/ }).click();
  await alice.page.getByLabel('Mot de passe du jeu').fill('wrong');
  await alice.page.getByRole('button', { name: 'Créer une partie' }).click();
  await expect(alice.page.getByRole('alert')).toContainText('Mauvais mot de passe');
  await alice.page.getByLabel('Mot de passe du jeu').fill(E2E_GAME_PASSWORD);
  await alice.page.getByRole('button', { name: 'Créer une partie' }).click();
  await alice.page.waitForURL(/\/room\/[A-Z0-9]{6}$/);
  const code = alice.page.url().split('/').at(-1)!;

  // So does joining: the field appears once the room is known to be locked.
  await bob.page.goto(`/join/${code}`);
  await bob.page.getByLabel('Ton pseudo').fill('Bob');
  const join = bob.page.getByRole('button', { name: 'Rejoindre', exact: true });
  await join.click();
  await expect(bob.page.getByRole('alert')).toContainText('demande un mot de passe');
  await bob.page.locator('#join-password').fill(E2E_GAME_PASSWORD);
  await join.click();
  await bob.page.waitForURL(`**/room/${code}`);

  await alice.page.getByLabel(/Enchères/).click();
  await startGame(alice);
  for (const { page } of players) {
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.getByText('On installe le plateau')).toHaveCount(0);
    await expect(page.getByText('La 3D ne démarre pas')).toHaveCount(0);
  }

  // Each player chooses a piece that nobody else has.
  await alice.page.getByRole('button', { name: 'Moulin', exact: true }).click();
  await expect(bob.page.getByRole('button', { name: 'Moulin', exact: true })).toBeDisabled();
  await expect(bob.page.getByRole('button', { name: /^Alice/ })).toContainText('Moulin');

  // The graphics card drops the scene: it is set up again by itself.
  await alice.page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await expect(alice.page.getByText('on réinstalle le plateau')).toBeVisible();
  await expect(alice.page.getByText('on réinstalle le plateau')).toHaveCount(0);

  // The whole board, then the view from above, then from space to space with the arrows (Start is in the corner).
  const space = alice.page.getByRole('region', { name: 'Case' });
  const camera = alice.page.getByRole('group', { name: 'Caméra' });
  await camera.getByRole('button', { name: 'Vue d’ensemble' }).click();
  await expect(camera.getByRole('button', { pressed: true })).toContainText('Vue d’ensemble');
  await alice.page.keyboard.press('r');
  await expect(space).toContainText('Départ');
  await alice.page.keyboard.press('ArrowLeft');
  await expect(space).toBeVisible();
  await expect(space).not.toContainText('Départ');
  await alice.page.keyboard.press('r');
  await expect(space).toHaveCount(0);
  await expect(camera.getByRole('button', { pressed: true })).toContainText('Vue d’ensemble');
  await alice.page.keyboard.press('p');
  await expect(camera.getByRole('button', { pressed: true })).toContainText('Mon pion');

  // The dice decide who starts; no trade before that.
  await expect(alice.page.getByText('Qui commence ?').first()).toBeVisible();
  await expect(alice.page.getByRole('button', { name: 'Échanger' })).toHaveCount(0);

  // Until both have rolled for their turn too, and somebody bought something.
  const used: Record<string, string[]> = { Alice: [], Bob: [] };
  const count = (name: string, label: string) =>
    used[name]!.filter((other) => other.startsWith(label)).length;
  await expect
    .poll(
      async () => {
        for (const player of players) {
          const label = await playOnce(player);
          if (label) used[player.name]!.push(label);
        }
        const bought = count('Alice', 'Acheter') + count('Bob', 'Acheter');
        return bought > 0 && count('Alice', 'Lancer') > 1 && count('Bob', 'Lancer') > 1;
      },
      { timeout: 120_000, intervals: [300] },
    )
    .toBe(true);

  // A trade, possible only during one's own turn: Alice gives 25 €, Bob asks for 40.
  const trade = alice.page.getByRole('button', { name: 'Échanger' });
  await expect
    .poll(
      async () => {
        if (await trade.isVisible()) return true;
        for (const player of players) await playOnce(player);
        return false;
      },
      { timeout: 60_000, intervals: [300] },
    )
    .toBe(true);
  await trade.click();
  await alice.page
    .getByRole('group', { name: 'Tu donnes' })
    .getByLabel(/^Argent/)
    .fill('25');
  await alice.page.getByRole('button', { name: 'Proposer à Bob' }).click();
  const offer = bob.page.getByRole('region', { name: 'Proposition d’échange' });
  await expect(offer).toContainText('Alice te propose');
  await offer.getByRole('button', { name: 'Contre-offre' }).click();
  const answer = bob.page.getByRole('region', { name: 'Ta contre-offre' });
  await answer
    .getByRole('group', { name: 'Alice donne' })
    .getByLabel(/^Argent/)
    .fill('40');
  await answer.getByRole('button', { name: 'Envoyer la contre-offre' }).click();
  await expect(offer).toContainText('Alice réfléchit');
  const received = alice.page.getByRole('region', { name: 'Proposition d’échange' });
  await expect(received).toContainText('Bob te propose');
  await expect(received).toContainText('Avant : 25 €');
  await received.getByRole('button', { name: 'Accepter' }).click();
  for (const window of [offer, received]) await expect(window).toHaveCount(0);

  // The host stops there: the richest wins.
  await alice.page.getByRole('button', { name: 'Terminer', exact: true }).click();
  await alice.page.getByRole('button', { name: 'Terminer et classer' }).click();
  for (const { page } of players) {
    await expect(page.getByRole('region', { name: 'Fin de la partie' })).toBeVisible();
  }
  await alice.page.getByRole('button', { name: 'Voir le classement' }).click();
  for (const { page } of players) await expect(page.locator('canvas')).toHaveCount(0);
});
