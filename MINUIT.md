# Minuit ✦

Une soirée par base SQLite. Utilise Node.js 24 LTS ou 26, avec npm.

## Lancer en local

1. Lance `npm ci`, puis `npm run dev`. Vite reconstruit les fichiers après modification. Recharge la page pour voir le résultat.
2. Conserve le lien privé de Tom affiché dans le terminal au premier démarrage. Ouvre-le dans ton navigateur. Ouvrir la racine seule ne donne aucun droit.
3. Dans Ma soirée, modifie le titre, la date et le budget. Tom participe. Ajoute chaque ami en distinguant les homonymes avec une initiale. Copie son lien immédiatement et envoie-le uniquement à cette personne.
4. Chacun confirme sa place et peut écrire sa liste. Actualise les confirmations. Retire les absents avant le tirage. Après confirmation définitive, la composition est verrouillée. Préviens tes amis manuellement.
5. Le même lien permet de retrouver son enveloppe. « Nouveau lien » invalide l’ancien accès pour les futures requêtes. Pour remplacer ton propre lien, lance `node minuit.cjs --recover` avec le même dossier de données.

## Tester

`npm test` utilise une base temporaire. Pour répéter avec des données fictives, lance `MINUIT_DATA="$(mktemp -d)" npm run dev`. Ouvre les liens dans des profils de navigateur distincts. Un lien localhost fonctionne seulement sur ton ordinateur.

## Pour les amis à distance

Utilise un serveur Node avec disque persistant et HTTPS. Lance `npm ci`, `npm run build` puis `npm start`. Sers uniquement le serveur Node, jamais le dossier du dépôt. Un hébergement statique seul ne suffit pas.

- MINUIT_DATA désigne le dossier privé persistant, par défaut ~/.minuit. Garde-le hors du dépôt et de dist.
- MINUIT_URL est l’origine publique HTTPS sans barre finale pour les liens du terminal. Crée les invitations depuis cette même origine.
- PORT vaut 3000 par défaut. HOST vaut 127.0.0.1. Utilise 0.0.0.0 seulement si la plateforme le demande, derrière son accès HTTPS.
- Utilise une seule instance et une base vierge pour la vraie soirée. Protège les journaux du premier démarrage, qui contiennent le lien de Tom. Sauvegarde la base à l’arrêt.

Les liens sont des clés d’accès, sans vérification d’adresse e-mail. Toute personne ayant le lien peut agir au nom de son titulaire. Le navigateur conserve la clé dans la session de l’onglet. Sur appareil partagé, ferme l’onglet. Ne publie jamais les liens. L’administrateur du serveur peut lire la base. Avec deux joueurs, le résultat est évident.
