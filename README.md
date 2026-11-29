# MOUMINE LIGDI TÉLÉCOM — Version 3

## Fonctionnalités
- Boutique responsive adaptée aux téléphones
- Catalogue avec photos et vidéos
- Recherche de produits et prix en FCFA
- Panier avec quantités et calcul du total
- Commande sur le site sans compte client
- Enregistrement des commandes dans SQLite
- Choix du paiement : à la livraison, Orange Money ou Moov Money
- Ouverture d'une conversation WhatsApp préremplie après commande si le numéro de boutique est configuré
- Espace administrateur : publier, supprimer et consulter les commandes; modifier l'état de commande et le statut de paiement
- API REST

## Installation
1. Installer Node.js 18+.
2. Ouvrir un terminal dans le dossier et exécuter `npm install`.
3. Copier `.env.example` en `.env`.
4. Configurer `ADMIN_PASSWORD` et `SESSION_SECRET` avec des valeurs longues et uniques.
5. Renseigner `WHATSAPP_NUMBER` au format international, chiffres uniquement, sans le signe + (exemple Burkina Faso : `22670123456`).
6. Lancer `npm start`.
7. Visiter `http://localhost:3000` et `/admin.html`.

## API
- `GET /api/config` — configuration publique WhatsApp
- `GET /api/products` — catalogue
- `GET /api/admin/gifts` — lister les cadeaux (admin)
- `POST /api/admin/gifts` — ajouter un cadeau avec photo facultative (admin)
- `PATCH /api/admin/gifts/:id` — activer/désactiver un cadeau (admin)
- `DELETE /api/admin/gifts/:id` — supprimer un cadeau non attribué (admin)
- `GET /api/admin/tickets` — tickets et commandes admissibles (admin)
- `POST /api/admin/tickets/:id/assign` — attribuer manuellement un cadeau (admin)
- `GET /api/tickets/:token` — consulter l’état d’un ticket par son lien privé
- `POST /api/tickets/:token/open` — ouvrir le ticket après attribution du cadeau
- `GET /api/products/:id` — détail d'un produit
- `POST /api/orders` — créer une commande sans compte
- `POST /api/admin/login` et `POST /api/admin/logout` — session admin
- `GET /api/admin/orders` — commandes (admin)
- `PATCH /api/admin/orders/:id` — modifier statuts (admin)
- `POST /api/products` — publier un produit (admin)
- `PUT /api/products/:id` — modifier un produit (admin)
- `DELETE /api/products/:id` — supprimer un produit (admin)

## Tickets promo
Le seuil est fixé côté serveur à 15 000 FCFA. Une commande atteignant ce montant crée un ticket unique. Le ticket reste en attente tant que l’administrateur n’a pas confirmé la commande (et que le paiement n’est pas en échec) puis attribué un cadeau depuis `/admin.html`. Le client ouvre ensuite le lien personnel affiché après la commande. L’attribution consomme une unité du stock du cadeau. Un ticket déjà attribué ne peut pas recevoir un second cadeau. Le système attribue un ticket par commande, et non un ticket par tranche de 15 000 FCFA.

## Important : paiement
La version actuelle enregistre le moyen de paiement choisi et le statut « en attente ». Elle ne débite aucun compte et ne confirme pas automatiquement les paiements Orange Money, Moov Money ou Wave. Pour encaisser en ligne, il faudra intégrer un prestataire de paiement compatible, obtenir ses identifiants marchands et configurer ses notifications/webhooks. Le paiement à la livraison reste une option de commande.

## Avant la mise en production
- Déployer derrière HTTPS.
- Utiliser un mot de passe fort et un `SESSION_SECRET` aléatoire.
- Configurer le numéro WhatsApp de l'entreprise.
- Remplacer le stockage local des médias par un stockage persistant si l'hébergeur ne conserve pas les fichiers.
- Ajouter limitation des tentatives de connexion, protection CSRF adaptée et stockage persistant des sessions.
- Sauvegarder la base SQLite et les médias.
- Tester les commandes, les statuts et le parcours mobile avant d'ouvrir le site au public.


## Déploiement Render (Web Service)
1. Publier le contenu de ce dossier dans un dépôt GitHub privé.
2. Dans Render : New > Web Service, connecter le dépôt.
3. Runtime : Node ; Build Command : `npm install` ; Start Command : `npm start`.
4. Ajouter un disque persistant monté sur `/var/data`.
5. Ajouter les variables d'environnement : `NODE_ENV=production`, `DATA_DIR=/var/data`, `ADMIN_PASSWORD` (mot de passe long et unique), `SESSION_SECRET` (secret aléatoire long), `WHATSAPP_NUMBER=22672642190`, `PHONE_NUMBER=22664384985`, `TIKTOK_URL=https://www.tiktok.com/@filsguandamin`. Ne pas définir PORT : Render le fournit.
6. Déployer, puis tester `/` et `/admin.html`.

La base SQLite et les fichiers téléversés sont écrits sous `DATA_DIR` afin qu'un disque Render monté sur `/var/data` les conserve. Sans disque persistant, commandes, produits et médias peuvent être perdus au redémarrage ou au redéploiement. Le disque persistant Render est associé à une seule instance et désactive les déploiements sans interruption.

La version actuelle ne réalise pas encore de paiement CinetPay réel. Elle enregistre seulement le mode choisi et un statut en attente.
