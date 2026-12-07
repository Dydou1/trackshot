import { cm360FromSens, sensFromCm360 } from './sens';

export interface Game {
  id: string;
  name: string;
  /** Degrés par count à sensibilité 1. Absent = pas de formule linéaire fiable. */
  yaw?: number;
  /** Nombre de décimales affichées pour la sensibilité convertie. */
  decimals: number;
  /** Libellé du champ de saisie de la sensibilité. */
  inputLabel: string;
  unit?: string;
  note?: string;
  /** FOV horizontal équivalent en 16:9 (préréglage), et sa source. */
  fov?: number;
  fovNote?: string;
}

export const GAMES: Game[] = [
  {
    id: 'valorant',
    name: 'Valorant',
    yaw: 0.07,
    decimals: 3,
    inputLabel: 'Sensibilité Valorant',
    fov: 103,
    fovNote: 'FOV fixe de Valorant.',
  },
  {
    id: 'fortnite',
    name: 'Fortnite',
    // 0,5555 par unité du fichier de config, soit 0,005555 par point de %.
    yaw: 0.005555,
    decimals: 1,
    unit: '%',
    inputLabel: 'Sensibilité X Fortnite (en %, ex. 8.0)',
    note: 'Valeur « Sensibilité X » en pourcentage. Pense à régler Y identique.',
    fov: 80,
    fovNote: 'FOV fixe de Fortnite (80 en horizontal).',
  },
  {
    id: 'cod',
    name: 'Call of Duty (BO6/BO7, Warzone, MW)',
    yaw: 0.0066,
    decimals: 2,
    inputLabel: 'Sensibilité Call of Duty',
    note: 'Sensibilité souris de base, multiplicateurs ADS non pris en compte.',
    fov: 103,
    fovNote: 'Valeur courante : remplace-la par ton FOV en jeu (il est horizontal).',
  },
  {
    id: 'battlefield',
    name: 'Battlefield 6',
    decimals: 1,
    inputLabel: 'cm/360 affiché dans les options du jeu',
    note: "La sensibilité de Battlefield n'est pas linéaire : utilise l'affichage cm/360 intégré au jeu.",
    fov: 110,
    fovNote: 'Valeur recommandée par EA : remplace-la par ton FOV en jeu (horizontal, de 85 à 120).',
  },
  {
    id: 'cs2',
    name: 'Counter-Strike 2',
    yaw: 0.022,
    decimals: 2,
    inputLabel: 'Sensibilité CS2',
    fov: 106,
    fovNote: 'FOV fixe de CS2 (90 en 4:3, soit 106 en 16:9).',
  },
  {
    id: 'apex',
    name: 'Apex Legends',
    yaw: 0.022,
    decimals: 2,
    inputLabel: 'Sensibilité Apex Legends',
    fov: 106,
    fovNote: "FOV par défaut d'Apex (90 en jeu, mesuré en 4:3, soit 106 en 16:9).",
  },
  {
    id: 'overwatch',
    name: 'Overwatch 2',
    yaw: 0.0066,
    decimals: 2,
    inputLabel: 'Sensibilité Overwatch 2',
    fov: 103,
    fovNote: "FOV par défaut d'Overwatch 2.",
  },
  {
    id: 'custom',
    name: 'Je connais mon cm/360',
    decimals: 1,
    inputLabel: 'cm/360',
  },
];

export function getGame(id: string): Game {
  return GAMES.find((g) => g.id === id) ?? GAMES[0];
}

/** cm/360 à partir de la saisie : sensibilité du jeu, ou directement un cm/360. */
export function inputToCm360(game: Game, value: number, dpi: number): number {
  return game.yaw ? cm360FromSens(value, game.yaw, dpi) : value;
}

/** Inverse de inputToCm360 : la valeur à saisir dans ce jeu pour obtenir ce cm/360. */
export function cm360ToInput(game: Game, cm360: number, dpi: number): number {
  return game.yaw ? sensFromCm360(cm360, game.yaw, dpi) : cm360;
}

export interface Conversion {
  game: Game;
  text: string;
}

/** Sensibilité équivalente dans chaque jeu, pour un cm/360 et un DPI donnés. */
export function convertAll(cm360: number, dpi: number): Conversion[] {
  return GAMES.filter((g) => g.id !== 'custom').map((game) => {
    if (!game.yaw) {
      return { game, text: `Régler jusqu'à afficher ${cm360.toFixed(1)} cm/360` };
    }
    const value = sensFromCm360(cm360, game.yaw, dpi).toFixed(game.decimals);
    return { game, text: game.unit ? `${value} ${game.unit}` : value };
  });
}
