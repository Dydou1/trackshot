# Consignes pour Claude — projet Trackshot

Trackshot : application web 3D (Vite + TypeScript + Three.js) pour tester et trouver sa sensibilité souris.
Réponses, commentaires de code et interface **en français**. L'utilisateur est alternant en administration systèmes : explications claires et guidées.

## Git

- Travailler **uniquement sur la branche `dev`**. Ne jamais pousser directement sur `main`.
- La mise en production passe par une pull request `dev` → `main`, que l'utilisateur fusionne lui-même.
- **Aucune attribution Claude dans l'historique** : l'utilisateur ne veut pas que Claude apparaisse comme contributeur.
  - Avant tout commit, configurer l'auteur du dépôt local :
    `git config user.name "Dylan"` et `git config user.email "49954314+Dydou1@users.noreply.github.com"`
  - Ne pas ajouter de ligne `Co-Authored-By`, `Claude-Session` ni de mention « Generated with Claude » dans les commits ou les PR.

## Audit obligatoire à chaque ajout ou modification

Avant chaque commit, sans attendre qu'on le demande :

1. **Vérifications automatiques** : `npm run check` (lint, types, tests, build, `npm audit`) doit être entièrement vert.
2. **Audit du code** (relire tout le diff) :
   - bugs et cas limites (valeurs nulles/NaN, angles qui passent par ±180°, pause/reprise, onglet en arrière-plan) ;
   - performance de la boucle de rendu (pas d'allocation ni de recherche DOM coûteuse à chaque image) ;
   - lisibilité, duplication, code mort ;
   - toute nouvelle logique a ses **tests unitaires**.
3. **Audit de sécurité** :
   - pas d'`innerHTML` / `outerHTML` / `insertAdjacentHTML` / `eval` : utiliser `textContent` ou le helper `h()` de `src/dom.ts` ;
   - toute donnée venant du `localStorage`, de l'URL ou d'un fichier est **non fiable** et doit être validée (voir `src/storage.ts`) ;
   - la CSP de `index.html` reste stricte ; la mettre à jour (au plus juste) si une nouvelle ressource est nécessaire ;
   - nouvelle dépendance : justifiée, maintenue, sans vulnérabilité (`npm audit`) ;
   - aucun secret dans le code ni dans les workflows ;
   - workflows GitHub Actions : permissions minimales, par job.
4. **Vérification en navigateur** quand l'interface ou le moteur change : `npm run test:e2e` (Playwright) doit passer, et tout nouvel écran ou parcours a son test dans `e2e/`. Les tests échouent sur toute erreur console ou violation CSP.
5. **Compte rendu** dans la réponse à l'utilisateur : un tableau `Gravité | Problème | Correction` (ou « rien à signaler »), et un résumé dans le message de commit. Corriger tout problème critique ou élevé avant de committer.

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run check` | Toutes les vérifications (à lancer avant chaque commit) |
| `npm run lint` / `npm run typecheck` / `npm test` / `npm run build` | Vérifications individuelles |
| `npm run test:e2e` | Tests de bout en bout Playwright (build + Chromium). Dans le conteneur cloud : `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e` |

TypeScript est volontairement en 6.0 : `typescript-eslint` ne prend pas encore en charge TypeScript 7.
