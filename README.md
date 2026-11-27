# MDS e-commerce design system

Multi-brand design system: design tokens from Figma, React components, and Storybook.

| Package | What it is |
| --- | --- |
| [`@saurabhdhakne-extentia/tokens`](packages/tokens) | Tokens as CSS variables, plus a TypeScript list of token names |
| [`@saurabhdhakne-extentia/ui`](packages/ui) | React components styled only with token variables |
| [`apps/storybook`](apps/storybook) | Storybook with Brand and Mode switchers |

## Getting started

Requires Node 24+. pnpm comes from `packageManager` through Corepack:

```sh
corepack enable pnpm
pnpm install
pnpm build          # tokens, then ui
pnpm storybook      # http://localhost:6006
pnpm typecheck && pnpm lint && pnpm test
```

## Tokens

The build reads `tokens/`. A Tokens Studio single-file export (`tokens/tokens.json`) is used when present; otherwise the build uses the DTCG resolver export (`tokens/tokens.resolver.json` and its per-set files). Sets: Core (primitives), Brand/<brand>, Semantic/<mode>, Responsive/Desktop and Responsive/Mobile.

`tokens/themes.config.json` lists the brands and modes. To add a brand, add its set in Figma and its name to `brands`; no code change is needed.

Outputs (`packages/tokens/dist`):

- `css/all.css`: everything. Core and responsive desktop on `:root`, each brand under `[data-brand="…"]`, each mode under `[data-theme="…"]`, mobile values inside `@media (max-width: 767px)`. The default brand and mode also apply on `:root`.
- `css/<brand>.css`: one brand for its site: Core, that brand on `:root`, both modes and the responsive values.
- `index.js` / `index.d.ts`: `tokens`, `tokenNames`, `TokenName`, `brands`, `modes`, `cssVar()`.

References stay as `var(--…)`, so any brand works with either mode. Put `data-brand` and `data-theme` on `<html>`.

The build fails on broken or circular references, or when a brand, mode or viewport is missing tokens the others define. Text/background pairs below 4.5:1 (configured in `packages/tokens/contrast.config.json`) are reported as warnings.

## Using the packages

```sh
# .npmrc
@saurabhdhakne-extentia:registry=https://npm.pkg.github.com
```

```ts
import '@saurabhdhakne-extentia/tokens/css/ocean.css';
import '@saurabhdhakne-extentia/ui/styles.css';
import { Button } from '@saurabhdhakne-extentia/ui';
```

## Workflow

- **Pull requests**: CI installs, builds tokens, typechecks, lints, tests, builds Storybook and checks for a changeset.
- **Figma updates**: Tokens Studio pushes to the `tokens` branch. A workflow adds a changeset if there is none, runs CI and opens or updates a PR into `develop`. Merging `develop` into `main` releases it.
- **Releases**: on `main`, Changesets keeps a "Version packages" PR open. Merging it publishes both packages to GitHub Packages and deploys Storybook to GitHub Pages.
