import type { Meta, StoryObj } from '@storybook/react-vite';
import { tokens, type TokenInfo } from '@saurabhdhakne-extentia/tokens';
import { useState } from 'react';

const semanticColors = tokens.filter((t) => t.collection === 'mode' && t.type === 'color');
const groups = Object.entries(
  semanticColors.reduce<Record<string, TokenInfo[]>>((acc, t) => {
    (acc[t.path[0]!] ??= []).push(t);
    return acc;
  }, {}),
);

function Swatch({ token }: { token: TokenInfo }) {
  // The theme decorator has already set data-brand/data-theme, and the story remounts when they change.
  const [value] = useState(() => getComputedStyle(document.documentElement).getPropertyValue(`--${token.name}`).trim());
  return (
    <figure style={{ margin: 0, display: 'grid', gap: 'var(--spacing-gap-space-gap-xs)' }}>
      <div
        style={{
          blockSize: 'var(--spacing-layout-space-layout-md)',
          background: `var(--${token.name})`,
          border: 'var(--border-width-25) solid var(--border-color)',
          borderRadius: 'var(--border-radius-100)',
        }}
      />
      <figcaption style={{ fontSize: 'var(--font-copy-caption-text-size)', lineHeight: 'var(--font-copy-caption-line-height)' }}>
        <code>--{token.name}</code>
        <br />
        <span style={{ color: 'var(--text-default-caption)' }}>{value}</span>
      </figcaption>
    </figure>
  );
}

function SemanticColors() {
  return (
    <div style={{ display: 'grid', gap: 'var(--spacing-layout-space-layout-sm)' }}>
      {groups.map(([group, list]) => (
        <section key={group}>
          <h2 style={{ textTransform: 'capitalize', color: 'var(--text-default-heading)' }}>{group}</h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(calc(var(--frame-width) / 8), 1fr))',
              gap: 'var(--spacing-gap-space-gap-md)',
            }}
          >
            {list.map((t) => (
              <Swatch key={t.name} token={t} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

const meta = {
  title: 'Foundations/Colors',
  component: SemanticColors,
  parameters: {
    docs: { description: { component: 'Semantic colour tokens for the brand and mode chosen in the toolbar.' } },
  },
} satisfies Meta<typeof SemanticColors>;

export default meta;

export const Semantic: StoryObj<typeof meta> = {
  // Remount when the toolbar changes so swatch values re-read the cascade.
  render: (_args, { globals }) => <SemanticColors key={`${String(globals.brand)}-${String(globals.mode)}`} />,
};
