# MDS design system

Multi-brand design-system monorepo (pnpm workspaces, Turborepo, Changesets, TypeScript).

- `tokens/`: design tokens from Figma, plus `themes.config.json` (brand and mode lists).
- `packages/tokens` (`@saurabhdhakne-extentia/tokens`): builds the tokens into CSS variables (`dist/css/all.css`, `dist/css/<brand>.css`) and a typed list of token names.
- `packages/ui` (`@saurabhdhakne-extentia/ui`): React components, built with Vite library mode.
- `apps/storybook`: Storybook for the ui package, with Brand and Mode toolbar menus.

Commands: `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm storybook`, `pnpm changeset`.

## Rules

1. **Components use only token CSS variables.** Never write hex (or any literal) colours or raw sizes (`px`, `rem`, …) in component styles or inline styles. Use `var(--token-name)` from the tokens package, and only names that exist in it: `stylelint`, ESLint and `packages/ui/test/token-usage.test.ts` enforce this. If a value you need has no token, raise it with design instead of hard-coding it.
2. **Never edit `tokens/tokens.json`** or any other file Figma or Tokens Studio writes under `tokens/` (`tokens.resolver.json` and the per-set JSON files). Only Tokens Studio writes these. Token changes come in through the `tokens` branch. `tokens/themes.config.json` is hand-maintained and is the one file there you may edit (for example to add a brand).
3. **Every component has stories for all its variants and states** in `apps/storybook/src/components/<Component>.stories.tsx`: each variant and size, plus hover, focus-visible, active (via `parameters.pseudo`), disabled, loading, error and any other state the component has.
4. **Every change includes a changeset.** Run `pnpm changeset` and commit the generated file. CI fails pull requests without one.
