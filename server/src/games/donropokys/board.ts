import { z } from 'zod';
import { BOARD_SIZE, JAIL_INDEX } from '@mini-jeux/shared/games/donropokys-board';
import type { Board, Card, Space } from '@mini-jeux/shared/games/donropokys-board';

// ---------------------------------------------------------------- the board file

const name = z.string().trim().min(1).max(40);
const amount = z.number().int().min(1).max(100_000);
const price = amount;
const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'couleur #rrggbb');

const spaceSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('street'),
    name,
    group: z.string().max(20),
    price,
    rents: z.array(amount).length(6),
    house: amount,
  }),
  z.strictObject({ kind: z.literal('station'), name, price }),
  z.strictObject({ kind: z.literal('utility'), name, price }),
  z.strictObject({ kind: z.literal('tax'), name, amount }),
  z.strictObject({ kind: z.literal('card'), name, deck: z.enum(['chance', 'chest']) }),
  z.strictObject({ kind: z.enum(['go', 'jail', 'parking', 'police']), name }),
]);

const change = z
  .number()
  .int()
  .min(-100_000)
  .max(100_000)
  .refine((n) => n !== 0, 'ne peut pas valoir 0');

const effectSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('money'), amount: change }),
  z.strictObject({ type: z.literal('each'), amount: change }),
  z.strictObject({
    type: z.literal('goto'),
    space: z
      .number()
      .int()
      .min(0)
      .max(BOARD_SIZE - 1),
  }),
  z.strictObject({ type: z.literal('steps'), steps: change.min(-12).max(12) }),
  z.strictObject({ type: z.literal('nearest'), kind: z.enum(['station', 'utility']) }),
  z.strictObject({ type: z.literal('jail') }),
  z.strictObject({ type: z.literal('jailFree') }),
  z.strictObject({ type: z.literal('repairs'), house: amount, hotel: amount }),
]);

const deckSchema = z.strictObject({
  name,
  cards: z
    .array(z.strictObject({ text: z.string().trim().min(1).max(200), effect: effectSchema }))
    .min(4)
    .max(60),
});

const boardSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(20),
    currency: z.string().min(1).max(3),
    salary: amount,
    bail: amount,
    groups: z.record(z.string().max(20), z.strictObject({ name, color })),
    palette: z.strictObject({ paper: color, ink: color, title: color }).optional(),
    spaces: z.array(spaceSchema).length(BOARD_SIZE),
    stationRents: z.array(amount).min(1).max(8),
    utilityFactors: z.array(amount).min(1).max(8),
    decks: z.strictObject({ chance: deckSchema, chest: deckSchema }),
  })
  .superRefine((board, ctx) => {
    const problem = (message: string, ...path: (string | number)[]) =>
      ctx.addIssue({ code: 'custom', message, path });
    // The 3D board draws these four in its corners.
    const corners = { 0: 'go', [JAIL_INDEX]: 'jail', 20: 'parking', 30: 'police' } as const;
    board.spaces.forEach((space, index) => {
      const corner = (corners as Record<number, string>)[index];
      const isCorner = ['go', 'jail', 'parking', 'police'].includes(space.kind);
      if (corner ? space.kind !== corner : isCorner) {
        problem(`les coins sont go (0), jail (10), parking (20) et police (30)`, 'spaces', index);
      }
      if (space.kind === 'street' && !Object.hasOwn(board.groups, space.group)) {
        problem(`groupe inconnu « ${space.group} »`, 'spaces', index);
      }
    });
    const count = (kind: Space['kind']) => board.spaces.filter((s) => s.kind === kind).length;
    if (count('station') > board.stationRents.length) problem('un loyer par gare', 'stationRents');
    if (count('utility') > board.utilityFactors.length) {
      problem('un facteur par compagnie', 'utilityFactors');
    }
    for (const deck of ['chance', 'chest'] as const) {
      board.decks[deck].cards.forEach(({ effect }, index) => {
        if (effect.type === 'nearest' && count(effect.kind) === 0) {
          problem(`aucune case « ${effect.kind} »`, 'decks', deck, 'cards', index);
        }
        // Landing on the police space through a card is what the "jail" effect is for, and a
        // card leading to a card space could chain without end.
        const target = effect.type === 'goto' ? board.spaces[effect.space] : undefined;
        if (target?.kind === 'card' || target?.kind === 'police') {
          problem('une carte ne mène ni à une carte ni à la police', 'decks', deck, 'cards', index);
        }
      });
    }
  });

/** Checks a board file; the message of the error says where to look. */
export function parseBoard(raw: unknown): Board {
  const parsed = boardSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.slice(0, 5);
  throw new Error(issues.map((issue) => `${issue.path.join('.')} : ${issue.message}`).join(' ; '));
}

// ---------------------------------------------------------------- the default board

/** Rents of a street from its bare rent. */
const rents = (base: number) =>
  [1, 5, 15, 40, 55, 68].map((factor, i) => (i === 0 ? base : Math.round((base * factor) / 5) * 5));

const street = (
  group: string,
  label: string,
  cost: number,
  base: number,
  house: number,
): Space => ({ kind: 'street', name: label, group, price: cost, rents: rents(base), house });
const station = (label: string): Space => ({ kind: 'station', name: label, price: 190 });
const utility = (label: string): Space => ({ kind: 'utility', name: label, price: 140 });
const chance: Space = { kind: 'card', name: 'Imprévu', deck: 'chance' };
const chest: Space = { kind: 'card', name: 'Cagnotte', deck: 'chest' };

const money = (text: string, value: number): Card => ({
  text: `${text} (${value > 0 ? '+' : '−'} ${Math.abs(value)} €)`,
  effect: { type: 'money', amount: value },
});

/** A walk through Paris, used when content/donropokys/board.json does not exist. */
export const DEFAULT_BOARD: Board = {
  title: 'Donropokys',
  currency: '€',
  salary: 200,
  bail: 50,
  groups: {
    brown: { name: 'Marron', color: '#8a5a3c' },
    sky: { name: 'Bleu ciel', color: '#7cc6e8' },
    pink: { name: 'Rose', color: '#d9488f' },
    orange: { name: 'Orange', color: '#f08a24' },
    red: { name: 'Rouge', color: '#d8322c' },
    yellow: { name: 'Jaune', color: '#f2cf1d' },
    green: { name: 'Vert', color: '#2f9e55' },
    blue: { name: 'Bleu nuit', color: '#2b4fb3' },
  },
  spaces: [
    { kind: 'go', name: 'Départ' },
    street('brown', 'Rue Ordener', 70, 3, 50),
    street('brown', 'Rue de la Goutte-d’Or', 80, 4, 50),
    chest,
    street('sky', 'Rue d’Avron', 90, 6, 50),
    station('Gare de l’Est'),
    street('sky', 'Rue des Pyrénées', 100, 7, 50),
    { kind: 'tax', name: 'Taxe de séjour', amount: 150 },
    street('sky', 'Rue de Ménilmontant', 110, 8, 50),
    chance,
    { kind: 'jail', name: 'Prison' },
    street('pink', 'Avenue de Choisy', 130, 10, 100),
    street('pink', 'Rue de Tolbiac', 150, 11, 100),
    utility('Fibre optique'),
    street('pink', 'Butte-aux-Cailles', 160, 12, 100),
    station('Gare d’Austerlitz'),
    street('orange', 'Rue de la Roquette', 170, 13, 100),
    chest,
    street('orange', 'Rue Oberkampf', 190, 15, 100),
    street('orange', 'Quai de Valmy', 210, 17, 100),
    { kind: 'parking', name: 'Parc gratuit' },
    street('red', 'Rue Monge', 220, 18, 150),
    street('red', 'Rue Mouffetard', 230, 19, 150),
    chance,
    street('red', 'Place de la Contrescarpe', 250, 21, 150),
    station('Gare de Bercy'),
    street('yellow', 'Rue Lepic', 260, 22, 150),
    street('yellow', 'Rue des Abbesses', 270, 23, 150),
    street('yellow', 'Place du Tertre', 290, 25, 150),
    utility('Chauffage urbain'),
    { kind: 'police', name: 'Au poste !' },
    street('green', 'Rue de Turenne', 310, 27, 200),
    chest,
    street('green', 'Rue des Rosiers', 320, 28, 200),
    street('green', 'Place des Vosges', 330, 30, 200),
    station('Châtelet'),
    street('blue', 'Quai d’Orsay', 360, 36, 200),
    { kind: 'tax', name: 'Prune de la fourrière', amount: 100 },
    street('blue', 'Île Saint-Louis', 420, 50, 200),
    chance,
  ],
  stationRents: [25, 50, 100, 200],
  utilityFactors: [4, 10],
  decks: {
    chance: {
      name: 'Imprévu',
      cards: [
        {
          text: 'Le GPS a recalculé : tu te retrouves à la case Départ. Il assume.',
          effect: { type: 'goto', space: 0 },
        },
        {
          text: 'Brunch à 48 € sur l’Île Saint-Louis. Tu y vas quand même.',
          effect: { type: 'goto', space: 38 },
        },
        {
          text: 'Quelqu’un a dit « on se rejoint rue Mouffetard ». Tu cours.',
          effect: { type: 'goto', space: 22 },
        },
        {
          text: 'Ton rendez-vous Tinder habite avenue de Choisy.',
          effect: { type: 'goto', space: 11 },
        },
        {
          text: 'Colis suspect : tout le monde descend à la prochaine gare. Loyer double si elle est prise.',
          effect: { type: 'nearest', kind: 'station' },
        },
        {
          text: 'Trafic interrompu. Rejoins la prochaine gare à pied. Loyer double si elle est prise.',
          effect: { type: 'nearest', kind: 'station' },
        },
        {
          text: 'Plus de wifi. Va te plaindre à la compagnie la plus proche.',
          effect: { type: 'nearest', kind: 'utility' },
        },
        {
          text: 'Tu as oublié tes clés. Recule de trois cases.',
          effect: { type: 'steps', steps: -3 },
        },
        {
          text: 'Contrôle dans le métro, et tu as tenté de sauter le portique. Au poste !',
          effect: { type: 'jail' },
        },
        {
          text: 'Ta tante est avocate. Garde cette carte pour sortir de prison.',
          effect: { type: 'jailFree' },
        },
        {
          text: 'Dégât des eaux dans tous tes immeubles : 25 € par maison, 100 € par hôtel.',
          effect: { type: 'repairs', house: 25, hotel: 100 },
        },
        money('Trottinette abandonnée en plein trottoir. Amende.', -15),
        {
          text: 'Tu as perdu au « un, deux, trois, c’est pour moi ». Tournée générale : 50 € à chacun.',
          effect: { type: 'each', amount: -50 },
        },
        money('Tu revends ta place de concert trois fois son prix.', 150),
        money('Ta vidéo de pigeon a fait deux millions de vues.', 50),
        money('Tu as retrouvé un ticket de caisse. Remboursé !', 30),
      ],
    },
    chest: {
      name: 'Cagnotte',
      cards: [
        {
          text: 'Le vent te pousse jusqu’à la case Départ.',
          effect: { type: 'goto', space: 0 },
        },
        money('Erreur de la banque. Personne n’a rien vu.', 200),
        money('Le dentiste a trouvé « deux-trois petites choses ».', -50),
        money('Tu as revendu tes cartes brillantes de CM2.', 50),
        {
          text: 'Le commissaire est fan de ta chaîne. Garde cette carte pour sortir de prison.',
          effect: { type: 'jailFree' },
        },
        {
          text: 'Tapage nocturne : karaoké, 3 h du matin, encore toi. Au poste !',
          effect: { type: 'jail' },
        },
        money('Ton ex te rembourse enfin les vacances.', 100),
        money('Les impôts s’excusent. Oui, vraiment.', 20),
        {
          text: 'C’est ton anniversaire ! Chaque joueur te donne 10 €.',
          effect: { type: 'each', amount: 10 },
        },
        money('Ton assurance vie arrive à échéance. Toi, non.', 100),
        money('Passage aux urgences pour une histoire d’huître.', -100),
        money('Ta trousse de fournitures scolaires de rentrée. À ton âge.', -50),
        money('Tu donnes ton avis en réunion. On te paie pour arrêter.', 25),
        {
          text: 'Ravalement de façade obligatoire : 40 € par maison, 115 € par hôtel.',
          effect: { type: 'repairs', house: 40, hotel: 115 },
        },
        money('Deuxième prix d’un concours de beauté. Il y avait deux candidats.', 10),
        money('Mamie a pensé à toi.', 100),
      ],
    },
  },
};
