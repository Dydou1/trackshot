# trackshot

Test your mouse sensitivity with tracking, flicking and precision drills, right in your browser.

**Live demo: https://dydou1.github.io/trackshot/**

Trackshot is a 3D web app that helps you **test your mouse sensitivity**, **find the one that suits you**, and carry it over to your games (Valorant, Fortnite, Call of Duty, Battlefield 6, CS2, Apex Legends, Overwatch 2).

> The app interface is currently in French.

## How it works

1. Enter your game, sensitivity and DPI. The app computes your **cm/360** (the distance of mouse travel needed for a full 360° turn), the universal measure used to compare sensitivity across games. The field of view is preset for each game.
2. Pick an activity in a 3D scene that reproduces that exact cm/360:
   - **★ Sensitivity finder** (about 8 minutes): you play short rounds at several sensitivities **without seeing them** (blind test). The app explores around your current value, narrows down between the best ones, then confirms the winner in a final A-B-B-A duel against your current sensitivity. You get a recommended cm/360, a confidence level, a score chart, a "comfort zone" and the matching value for every supported game.
   - **Flick**: targets pop up and you hit them as fast as possible. Each movement is analysed to tell whether you **overshoot** the target (sensitivity too high?) or **stop short** of it (sensitivity too low?).
   - **Micro-precision**: small, close targets that measure fine control.
   - **Tracking**: keep your crosshair on a moving target. The app measures whether you tend to be **ahead of** or **behind** it.
3. Single drills give you a score, detailed stats and an **adjustment suggestion** (about ±10 %) that you can try in one click.

### Check your hardware

- **Real DPI checker**: drag your mouse three times between two marks on a ruler (10 cm by default). The app counts the raw counts and tells you your **real DPI**, which is often a few percent off the advertised value, and offers to use it so every cm/360 and conversion is exact.
- **Acceleration detector**: three slow drags then three fast drags between the same two marks. Without acceleration they cover the same distance; otherwise the app tells you how much and where to turn it off.

### Track your progress

The **Progress** page shows your scores over time for each drill, the history of the finder's recommendations and every saved session.
You can **export** all your data (settings + history) to a JSON file and **import** it in another browser or on another PC. Imported files are validated field by field: anything invalid is ignored.

> 💡 For reliable measurements, use **Chrome or Edge**: they provide raw mouse input, without Windows pointer acceleration.
> On other browsers, turn off "Enhance pointer precision" in Windows.

## Development

Requirements: Node.js 20 or later.

```bash
npm install
```

```bash
npm run dev
```

| Command | Purpose |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm test` | Unit tests (sensitivity maths, movement analysis, sensitivity finder, hardware tools, storage) |
| `npm run test:e2e` | End-to-end tests in Chromium with Playwright (builds the app first) |
| `npm run build` | Type check + production build into `dist/` |
| `npm run preview` | Serve the `dist/` folder locally |
| `npm run lint` | ESLint, including security rules (no `innerHTML`, no `eval`…) |
| `npm run typecheck` | TypeScript type check (app, unit tests and end-to-end tests) |
| `npm run check` | Every check at once (lint, types, unit tests, build, dependency audit) |

### End-to-end tests

The first time, download Chromium for Playwright:

```bash
npx playwright install chromium
```

```bash
npm run test:e2e
```

The tests drive the real app: menu and settings, a full drill with pause/resume, the whole sensitivity finder, the DPI checker and acceleration detector (with simulated mouse movements), and the Progress page (export, import of a booby-trapped file). Each test fails on any console error or CSP violation. Game time is simulated (`page.clock`), so a 30-second drill runs in a few seconds.

### Project structure

```
src/
├── main.ts            # Controller: screens and session flow
├── sens.ts            # cm/360 ⇄ sensitivity formulas
├── games.ts           # Supported games and conversions
├── engine/engine.ts   # Three.js scene, FPS camera, pointer lock
├── modes/             # Drills (flick, micro-precision, tracking)
├── finder/            # Sensitivity finder algorithm (pure, unit-tested)
├── tools/             # Real DPI checker and acceleration detector
├── ui/                # Finder results, Progress page and charts
├── storage.ts         # Settings, history, JSON export/import (validated)
└── analysis/          # Movement analysis and diagnosis
tests/                 # Unit tests (Vitest)
e2e/                   # End-to-end tests (Playwright)
```

## CI/CD

| Workflow | Trigger | Purpose |
|---|---|---|
| **CI** (`ci.yml`) | push to `dev`, pull requests | Lint, types, unit tests, build, end-to-end tests in Chromium, dependency audit and package signature verification |
| **CD** (`deploy.yml`) | push to `main` | Re-runs the CI, then publishes the site to GitHub Pages |
| **CodeQL** (`codeql.yml`) | push, pull requests, every Monday | Security analysis of the code and workflows (*Security* tab) |
| **Dependabot** (`dependabot.yml`) | weekly | Proposes dependency and action updates on `dev` |

Workflow: development happens on `dev` (every push is checked by the CI), then a pull request from `dev` to `main` triggers the deployment.

### Enabling GitHub Pages (one-time setup)

In the GitHub repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
The site is then available at `https://dydou1.github.io/trackshot/`.

## Security

- No network requests, no account, no data sent anywhere: everything stays in the browser (`localStorage`).
- Strict Content Security Policy: only the site's own resources are allowed.
- Data read back from `localStorage` or from an imported file is validated before use; invalid entries are ignored.
- End-to-end tests check that a booby-trapped import file cannot inject HTML or run code.
