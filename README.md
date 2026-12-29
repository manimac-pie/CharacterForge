# Character Forge

A D&D 5e character creator that runs entirely in the browser and is hosted on GitHub Pages.

- **5e (2014) and 5.5e (2024) rules**, levels 1–20, **multiclassing** with a reorderable level timeline
- Choose which **books** to use; descriptions are the book text from the 5etools data
- **Download** your character as a filled-in **PDF** character sheet, its **features & spells** as full pages or as a **booklet** to print and fold, or **JSON**
- **Upload** any of them later to keep editing or level up. The PDFs have the full character embedded in them.
- Nothing is stored on a server or in the browser

## How it works

Game data and artwork are **fetched at runtime** from the
[5etools-src](https://github.com/5etools-mirror-3/5etools-src) and 5etools-img mirrors
(the URLs can be changed in Settings → Advanced). This repository contains only the app code and the
fillable character sheet (`public/character-sheet.pdf`); no 5etools data is copied into it.

Many class features exist in the books only as text. For those, the app also reads 5etools' **Foundry VTT data**
(`class/foundry.json`, `foundry-feats.json`, `foundry-races.json`, `foundry-optionalfeatures.json`): structured
proficiencies, expertise, resistances and senses, plus always-on effects such as speed, AC formulas, HP and
ability score bonuses (`src/rules/foundry.ts`). Features that data doesn't cover are handled by a small
hand-written table in the same format (`src/rules/featureEffects.ts`: Unarmored Defense, Defense, Eyes of Night,
Primal Champion…). Everything applied this way is listed under
"Applied automatically" in the wizard and on the Review page. `npm run report:gaps` (after `npm run test:data`)
lists features whose text mentions a sheet change but that have no structured data.

**Homebrew & third-party books** (e.g. *The Crooked Moon*) can be added in Settings. They're searched in and loaded
from 5etools' community homebrew collection ([TheGiddyLimit/homebrew](https://github.com/TheGiddyLimit/homebrew)), or from
any link to a 5etools-format `.json`. The chosen homebrew is saved with the character, so uploading the file reloads it.
Subclasses written for the 2014 classes also work on 2024 characters: they start at level 3, the way 5etools handles older official subclasses.
Homebrew spells that no class has on its list can be chosen by every spellcaster; they're marked "No Class List".

The saved character stores only your *choices* (species, classes in level order, feats, spells, …).
Everything else (scores, HP, AC, spell slots…) is recalculated from the data, so files stay small and
re-uploads are exact.

```
src/
  data/      loading 5etools JSON, _copy/_versions resolution, edition & book filtering
  model/     Character + Settings types, level-timeline helpers
  rules/     analyze.ts (choices & grants), derive.ts (final sheet), spellcasting, equipment
  io/        JSON import/export, PDF fill + embed + import (fieldMap.ts maps the sheet's fields)
  ui/        React pages: Home, Settings, Wizard steps, Summary
  assets/    fonts, icons, paper texture and brush-edge masks of the Player's Handbook look
```

## Development

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests
npm run test:data  # also runs tests against the real 5etools data (downloads to .cache/)
npm run build      # production build in dist/
```

## Deploying to GitHub Pages

1. Push this repository to GitHub (branch `main`).
2. In the repository settings → **Pages**, set **Source** to **GitHub Actions**.
3. Every push to `main` runs `.github/workflows/deploy.yml`, which tests, builds and publishes the site.

The build uses a relative base path, so it works at `https://<user>.github.io/<repo>/` without changes.

## Notes

D&D content shown by the app belongs to Wizards of the Coast; it is loaded from the 5etools mirror at
runtime and is not redistributed by this repository. The character sheet PDF is WotC's freely
distributed fillable sheet.

Included in this repository (`src/assets/handbook/`), and credited in the app under Settings:

- The [Solbera fonts](https://github.com/jonathonf/solbera-dnd-fonts), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- Icons by Lorc, Delapouite and Skoll from [game-icons.net](https://game-icons.net), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
