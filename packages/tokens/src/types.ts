/** A design token after normalisation: DTCG `$value`/`$type`, values as CSS-ready strings or numbers. */
export interface Token {
  $value: string | number;
  $type?: string;
  $description?: string;
}

export interface TokenTree {
  [key: string]: TokenTree | Token | string | undefined;
}

/** The four Figma collections the system is built from. */
export type Collection = 'core' | 'brand' | 'mode' | 'responsive';

export interface ThemesConfig {
  brands: string[];
  modes: string[];
  defaultBrand: string;
  defaultMode: string;
  /** Collection names as they appear in the token source (matched case-insensitively). */
  collections: Record<Collection, string>;
  responsive: {
    base: string;
    overrides: { context: string; media: string }[];
  };
}

/** Every set the build needs, already normalised. */
export interface TokenSource {
  /** Where the tokens came from, for log output. */
  origin: string;
  core: TokenTree;
  brands: Record<string, TokenTree>;
  modes: Record<string, TokenTree>;
  responsive: Record<string, TokenTree>;
}
