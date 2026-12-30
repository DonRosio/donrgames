import { expect, test } from '@playwright/test';
import { closeAll, createRoom, joinRoom, openPlayer, startGame } from './helpers.ts';
import type { Player } from './helpers.ts';

let players: Player[] = [];

test.afterEach(async () => {
  for (const player of players) expect(player.errors, player.name).toEqual([]);
  await closeAll(players);
  players = [];
});

const NAMES = ['Alice', 'Bob', 'Carol', 'Dave'];

/** A gesture that is certainly wrong, on whichever of these modules the bomb has. */
async function blowUp(defuser: Player) {
  const region = (name: string) => defuser.page.getByRole('region', { name, exact: true });
  // The wheels never start on the right word, and the radio never starts on the right frequency.
  if (await region('Mot de passe').count()) {
    await region('Mot de passe').getByRole('button', { name: 'Valider' }).click();
  } else if (await region('Morse').count()) {
    await region('Morse').getByRole('button', { name: 'Émettre' }).click();
  } else {
    // Neither of them: this bomb has all the others. One wire is right, the others are wrong; if
    // the first one happens to be the right one, the symbols are pressed in any order.
    const boom = defuser.page.getByRole('heading', { name: 'BOUM' });
    for (const name of ['Fils', 'Symboles']) {
      for (const button of await region(name).getByRole('button').all()) {
        if (await button.isDisabled()) continue;
        await button.click();
        // Wait for the outcome: the bomb disappears when it blows up.
        await expect(boom.or(button.and(defuser.page.locator(':disabled')))).toBeVisible();
        if (await boom.isVisible()) return;
      }
    }
  }
}

test('Désamorçage with four players: roles, separate manuals, six modules, four bombs', async ({
  browser,
}) => {
  players = await Promise.all(NAMES.map((name) => openPlayer(browser, name)));
  const [alice] = players as [Player, ...Player[]];
  const code = await createRoom(alice, 'Désamorçage');
  for (const player of players.slice(1)) await joinRoom(player, code);

  // One error is enough to blow the bomb up.
  const strikes = alice.page.getByLabel('Erreurs avant explosion');
  await strikes.fill('1');
  await strikes.blur();
  await startGame(alice);

  const defusers = new Set<string>();
  for (let round = 1; round <= 4; round++) {
    for (const player of players) {
      await expect(player.page.getByText(`Bombe ${round} / 4`)).toBeVisible();
      await expect(player.page.getByText('La bombe explose à la première erreur.')).toBeVisible();
    }
    const defuser = await (async () => {
      for (const player of players) {
        if (await player.page.getByRole('heading', { name: 'Tu es le démineur' }).isVisible()) {
          return player;
        }
      }
      throw new Error('no defuser');
    })();
    defusers.add(defuser.name);
    if (round === 1) {
      // The sound can be turned off, and on again (it is made in the browser, no file).
      const toggle = alice.page.getByRole('button', { name: /^.{0,3}Son/ });
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await toggle.click();
      await expect(toggle).toHaveText(/Son coupé/);
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    }
    for (const player of players) {
      await player.page.getByRole('button', { name: 'Je suis prêt' }).click();
    }

    // The defuser sees the bomb and no manual: six modules, and the purge asleep.
    for (const player of players) {
      await expect(player.page.getByRole('timer', { name: 'Chrono de la bombe' })).toBeVisible();
      await expect(player.page.getByText('Modules désamorcés : 0 / 6')).toBeVisible();
    }
    await expect(defuser.page.getByRole('region', { name: 'Purge', exact: true })).toBeVisible();
    await expect(defuser.page.getByText('AU REPOS')).toBeVisible();
    await expect(defuser.page.locator('article')).toHaveCount(0);

    // Each expert sees their own sheets, not the bomb, and the three manuals are different.
    const experts = players.filter((p) => p !== defuser);
    const manuals: string[] = [];
    for (const expert of experts) {
      await expect(expert.page.getByRole('region', { name: 'Purge', exact: true })).toHaveCount(0);
      const sheets = expert.page.locator('article');
      expect(await sheets.count()).toBeGreaterThanOrEqual(4);
      manuals.push((await sheets.allTextContents()).join('|'));
    }
    expect(new Set(manuals).size).toBe(3);

    if (round === 1) {
      // Every sheet is a block that unfolds, closed at first: the titles give the overview.
      const sheets = experts[0]!.page.locator('article details');
      await expect(sheets.first()).toBeVisible();
      await expect(experts[0]!.page.locator('article details[open]')).toHaveCount(0);
      await sheets.first().locator('summary').click();
      await expect(experts[0]!.page.locator('article details[open]')).toHaveCount(1);
      await sheets.first().locator('summary').click();
      await expect(experts[0]!.page.locator('article details[open]')).toHaveCount(0);

      // The bomb: two rows of three modules, then the purge alone, in the middle.
      const boxes = await Promise.all(
        ['Fils', 'Bouton', 'Symboles', 'Labyrinthe', 'Couleurs', 'Morse', 'Mémoire', 'Mot de passe']
          .map((name) => defuser.page.getByRole('region', { name, exact: true }))
          .map(async (region) => ((await region.count()) > 0 ? region.boundingBox() : null)),
      );
      const modules = boxes.filter((box) => box !== null);
      expect(modules).toHaveLength(6);
      const purge = (await defuser.page
        .getByRole('region', { name: 'Purge', exact: true })
        .boundingBox())!;
      const rows = [...new Set(modules.map((box) => Math.round(box.y)))];
      expect(rows).toHaveLength(2);
      for (const y of rows)
        expect(modules.filter((box) => Math.round(box.y) === y)).toHaveLength(3);
      expect(purge.y).toBeGreaterThan(Math.max(...modules.map((box) => box.y + box.height)) - 1);
      const left = Math.min(...modules.map((box) => box.x));
      const right = Math.max(...modules.map((box) => box.x + box.width));
      expect(Math.abs(purge.x + purge.width / 2 - (left + right) / 2)).toBeLessThan(3);
    }

    if (round === 1) {
      const button = defuser.page.getByRole('button', { name: /^Bouton / });
      if (await button.count()) {
        // Holding the big button lights its strip up (released at once, right or wrong).
        await button.scrollIntoViewIfNeeded();
        const box = (await button.boundingBox())!;
        await defuser.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await defuser.page.mouse.down();
        await expect(defuser.page.getByRole('img', { name: /^Bande (?!éteinte)/ })).toBeVisible();
        await defuser.page.mouse.up();
        // Released at the right time or not: wait for the answer. An error ends this bomb.
        const boom = defuser.page.getByRole('heading', { name: 'BOUM' });
        const solved = defuser.page.getByRole('img', { name: 'désamorcé', exact: true });
        await expect(boom.or(solved)).toBeVisible();
        if (await boom.count()) {
          for (const player of players) {
            await expect(player.page.getByRole('heading', { name: 'BOUM' })).toBeVisible();
          }
          await alice.page.getByRole('button', { name: 'Bombe suivante' }).click();
          continue;
        }
      }
    }

    await blowUp(defuser);
    for (const player of players) {
      await expect(player.page.getByRole('heading', { name: 'BOUM' })).toBeVisible();
    }
    await alice.page
      .getByRole('button', { name: round < 4 ? 'Bombe suivante' : 'Voir le bilan' })
      .click();
  }

  // Everybody was the defuser once.
  expect(defusers.size).toBe(4);
  for (const player of players) {
    await expect(player.page.getByText('Classement final · Désamorçage')).toBeVisible();
  }
});
