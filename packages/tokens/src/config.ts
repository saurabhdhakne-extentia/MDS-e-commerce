import { readFileSync } from 'node:fs';
import type { ThemesConfig } from './types.ts';

/** Reads and validates tokens/themes.config.json. */
export function loadThemesConfig(path: string): ThemesConfig {
  const config = JSON.parse(readFileSync(path, 'utf8')) as Partial<ThemesConfig>;
  const problems: string[] = [];
  const nameList = (key: 'brands' | 'modes') => {
    const list = config[key];
    if (!Array.isArray(list) || list.length === 0) problems.push(`"${key}" must be a non-empty array`);
    else if (list.some((n) => typeof n !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(n)))
      problems.push(`"${key}" entries must be lowercase kebab-case names`);
  };
  nameList('brands');
  nameList('modes');
  if (!config.collections?.core || !config.collections.brand || !config.collections.mode || !config.collections.responsive)
    problems.push('"collections" must name the core, brand, mode and responsive collections');
  if (!config.responsive?.base || !Array.isArray(config.responsive.overrides))
    problems.push('"responsive" must have a "base" context and an "overrides" array');
  const defaultBrand = config.defaultBrand ?? config.brands?.[0];
  const defaultMode = config.defaultMode ?? config.modes?.[0];
  if (defaultBrand && !config.brands?.includes(defaultBrand)) problems.push(`defaultBrand "${defaultBrand}" is not in "brands"`);
  if (defaultMode && !config.modes?.includes(defaultMode)) problems.push(`defaultMode "${defaultMode}" is not in "modes"`);
  if (problems.length) throw new Error(`Invalid ${path}:\n  - ${problems.join('\n  - ')}`);
  return { ...(config as ThemesConfig), defaultBrand: defaultBrand!, defaultMode: defaultMode! };
}
