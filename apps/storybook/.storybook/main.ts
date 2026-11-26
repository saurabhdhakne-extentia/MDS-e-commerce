import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.mdx', '../src/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y', 'storybook-addon-pseudo-states'],
  framework: { name: '@storybook/react-vite', options: {} },
  viteFinal: (config) => {
    // Use the ui package's source so component edits hot-reload without rebuilding the package.
    config.resolve ??= {};
    config.resolve.alias = {
      ...config.resolve.alias,
      '@saurabhdhakne-extentia/ui': fileURLToPath(new URL('../../../packages/ui/src/index.ts', import.meta.url)),
    };
    return config;
  },
};

export default config;
