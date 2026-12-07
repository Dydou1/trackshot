# trackshot

Test your mouse sensitivity with tracking, flicking and precision drills, right in your browser.

Trackshot est une application web 3D qui t'aide à **tester ta sensibilité souris** et à **trouver celle qui te convient**, puis à la reporter dans tes jeux (Valorant, Fortnite, Call of Duty, Battlefield 6, CS2, Apex, Overwatch 2).

## Fonctionnement

1. Tu indiques ton jeu, ta sensibilité et ton DPI. L'app calcule ton **cm/360** (les centimètres de tapis nécessaires pour faire un tour complet), la mesure qui permet de comparer tous les jeux.
2. Tu lances un exercice de 30 secondes dans une scène 3D qui reproduit exactement ce cm/360 :
   - **Flick** : des cibles apparaissent, il faut les toucher au plus vite. L'app analyse chaque geste pour savoir si tu **dépasses** la cible (sensibilité trop haute ?) ou si tu **t'arrêtes avant** (sensibilité trop basse ?).
   - **Tracking** : il faut garder le viseur sur une cible mobile. L'app mesure si tu es plutôt **en avance** ou **en retard** sur elle.
3. Tu obtiens un score, des statistiques et une **suggestion d'ajustement** (environ ±10 %) que tu peux tester en un clic.

> 💡 Pour des mesures fiables, utilise **Chrome ou Edge** : ils fournissent le mouvement brut de la souris, sans l'accélération de Windows.
> Sur les autres navigateurs, désactive « Améliorer la précision du pointeur » dans Windows.

## Développement

Prérequis : Node.js 20 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement avec rechargement à chaud |
| `npm test` | Tests unitaires (calculs de sensibilité, analyse des gestes) |
| `npm run build` | Vérification des types + génération du site dans `dist/` |
| `npm run preview` | Sert localement le contenu de `dist/` |

### Organisation du code

```
src/
├── main.ts            # Contrôleur : écrans, déroulé d'une session
├── sens.ts            # Formules cm/360 ⇄ sensibilité
├── games.ts           # Jeux pris en charge et conversions
├── engine/engine.ts   # Scène Three.js, caméra FPS, verrouillage souris
├── modes/             # Exercices (flick, tracking)
└── analysis/          # Analyse des gestes et diagnostic
```

## Déploiement (GitHub Pages)

Le workflow `.github/workflows/deploy.yml` construit et publie le site automatiquement à chaque push sur `main`.

À faire **une seule fois** : dans le dépôt GitHub, ouvrir **Settings → Pages** et choisir **Source : GitHub Actions**.

Le site est ensuite disponible à l'adresse `https://<utilisateur>.github.io/trackshot/`.
