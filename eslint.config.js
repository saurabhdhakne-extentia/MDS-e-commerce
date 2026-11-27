import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import storybook from 'eslint-plugin-storybook';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/storybook-static/**', '**/node_modules/**', '**/.turbo/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    // Components style themselves through token variables only.
    files: ['packages/ui/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'Literal[value=/#[0-9a-fA-F]{3,8}\\b/]', message: 'Use a token CSS variable instead of a hex colour.' },
        { selector: 'Literal[value=/\\d(px|rem|em)\\b/]', message: 'Use a token CSS variable instead of a raw size.' },
        { selector: 'JSXAttribute[name.name="style"]', message: 'Style components in their CSS module, with token variables.' },
      ],
    },
  },
  ...storybook.configs['flat/recommended'],
);
