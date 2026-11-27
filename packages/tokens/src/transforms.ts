import type { TransformedToken } from 'style-dictionary/types';

/** Token types that are lengths when exported as plain numbers (DTCG and Tokens Studio names). */
const LENGTH_TYPES = new Set([
  'dimension',
  'spacing',
  'sizing',
  'borderRadius',
  'borderWidth',
  'fontSizes',
  'fontSize',
  'lineHeights',
  'lineHeight',
  'paragraphSpacing',
]);

/** For the generic "number" type, the token's path decides whether it is a length. */
const LENGTH_PATH = /(spacing|space|radius|border-width|font-size|text-size|line-height|frame-width|scale)/i;

const isPlainNumber = (v: unknown) => typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()));

/**
 * True when a token is a unitless length that should get "px": spacing, radius, border width, font size,
 * line height and frame width. Font weights are never touched.
 */
export function needsPx(token: Pick<TransformedToken, 'path' | '$type' | 'type' | '$value' | 'value'>): boolean {
  const value = token.$value ?? token.value;
  const type = String(token.$type ?? token.type ?? '');
  const path = token.path.join('-');
  if (!isPlainNumber(value)) return false;
  if (/weight/i.test(type) || /weight/i.test(path)) return false;
  if (LENGTH_TYPES.has(type)) return true;
  return type === 'number' && LENGTH_PATH.test(path);
}

export const pxTransform = {
  name: 'mds/size/px',
  type: 'value' as const,
  filter: (token: TransformedToken) => needsPx(token),
  transform: (token: TransformedToken) => `${String(token.$value ?? token.value).trim()}px`,
};
