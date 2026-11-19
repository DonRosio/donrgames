// Orders of the Droïde in Among Legends: plain data, shared by the server (draw) and the client.

/** An order every 3 to 7 minutes of game time, at random. */
export const DROID_MIN_DELAY_MS = 3 * 60_000;
export const DROID_MAX_DELAY_MS = 7 * 60_000;

/** Read aloud by the browser after the alarm: short sentences, in French. */
export const DROID_ORDERS: readonly string[] = [
  // Moves
  'Va en bot lane maintenant.',
  'Va en top lane maintenant.',
  'Va en mid lane maintenant.',
  'Rentre à la base tout de suite.',
  'Va poser une ward dans la rivière.',
  'Va dans la jungle ennemie.',
  'Reste sous ta tourelle pendant 15 secondes.',
  'Va te cacher dans le buisson le plus proche.',
  'Rejoins ton allié le plus proche et suis-le pendant 10 secondes.',
  'Ne quitte pas ta lane pendant deux minutes.',
  'Va à la lane la plus proche en passant par la rivière.',
  'Reste dans la jungle alliée pendant 15 secondes.',
  // Shopping
  'À ton prochain retour, achète une ward de contrôle.',
  'À ton prochain retour, achète une potion.',
  'Vends ton trinket et prends l’autre.',
  'Achète le composant le moins cher de la boutique.',
  'N’achète rien à ton prochain retour.',
  'Garde au moins 1000 pièces d’or en poche jusqu’au prochain ordre.',
  // Pings
  'Ping ton jungler trois fois.',
  'Ping le pit du Dragon.',
  'Ping le pit du Nashor.',
  'Ping « danger » sur toi-même.',
  'Ping « en route » vers la mid lane trois fois.',
  'Ping une ward ennemie, même imaginaire.',
  'Ping « disparu » sur le laner adverse.',
  'Ping ton propre sort d’invocateur.',
  'Ping ton ultime.',
  'Ping « besoin de vision » trois fois.',
  // Chat, voice chat and emotes
  'Fais ta danse pendant cinq secondes.',
  'Fais une blague dans le vocal.',
  'Fais une référence des réseaux sociaux dans le vocal.',
  'Affiche ton icône de maîtrise.',
  'Fais une émote au prochain kill de ton équipe.',
  'Écris « on fait le drake ? » dans le chat, même s’il est mort.',
  'Fais un compliment à ton support dans le vocal.',
  // Farm and objectives
  'Ne prends aucun sbire pendant 30 secondes.',
  'Tape le camp allié le plus proche.',
  'Pose une ward dans la jungle ennemie.',
  'Va aider ton équipe sur le prochain objectif.',
  'Last-hit uniquement, sans auto-attaquer les sbires, pendant 30 secondes.',
  'Pousse ta lane jusqu’à la tourelle ennemie.',
  'Laisse ta lane se faire repousser pendant une minute.',
  // Fights
  'N’utilise pas ton ultime pendant deux minutes.',
  'Utilise ton ultime dès que possible.',
  'Ne prends pas le prochain kill, laisse-le à un allié.',
  'Engage le prochain combat avec ton Flash.',
  'Ne combats personne pendant une minute.',
  'Protège ton carry dans le prochain combat.',
  'Recule dès que ta vie passe sous la moitié.',
  'Attaque l’ennemi avec le plus de kills.',
  // Spells and abilities
  'N’utilise pas ton Flash pendant trois minutes.',
  'Utilise ton Flash maintenant, sans raison.',
  'N’utilise que ton A pendant 30 secondes.',
  'N’utilise que des auto-attaques pendant 30 secondes.',
  'Utilise ton second sort d’invocateur dès que possible.',
  'Utilise tous tes sorts d’un coup sur le prochain sbire.',
  'Recall et annule le recall trois fois.',
  // Behaviour
  'Bouge en zigzag jusqu’à ta prochaine destination.',
  'Fais un tour complet sur toi-même avant de bouger.',
  'Reste immobile pendant 5 secondes.',
  'Tourne autour de ta tourelle trois fois.',
  'Suis le support de ton équipe pendant 30 secondes.',
  'Passe par chaque buisson de ta lane.',
  'Ne dépasse pas ta propre moitié de carte pendant une minute.',
  // Voice chat challenges
  'Annonce tout haut, à l’oral, ton prochain mouvement avant de le faire.',
  'Parle uniquement en anglais à l’oral pendant une minute.',
  'Compte tes sbires tués à voix haute pendant une minute.',
  'Dis « affirmatif » à chaque phrase d’un allié pendant une minute.',
  'Ne parle plus à l’oral pendant deux minutes.',
  'Félicite à l’oral le prochain allié qui fait un kill.',
  'Dis « je suis en mission » quand on te demande ce que tu fais.',
  // Bonus
  'Retourne à la base et achète une ward de contrôle, puis reviens.',
  'Va poser une ward sur le Dragon ou sur le Nashor.',
  'Rejoins le combat le plus proche, ou va pinger le Dragon s’il n’y en a pas.',
];
