import type { Decorator, Preview } from '@storybook/react-vite';
import '@saurabhdhakne-extentia/tokens/css/all.css';
import themes from '../../../tokens/themes.config.json';

const title = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

/** Sets data-brand / data-theme on the preview's <html>, where all.css scopes each brand and mode. */
const withTheme: Decorator = (Story, context) => {
  const root = document.documentElement;
  root.dataset.brand = String(context.globals.brand ?? themes.defaultBrand);
  root.dataset.theme = String(context.globals.mode ?? themes.defaultMode);
  return <Story />;
};

const preview: Preview = {
  globalTypes: {
    brand: {
      description: 'Brand',
      toolbar: {
        title: 'Brand',
        icon: 'paintbrush',
        items: themes.brands.map((value) => ({ value, title: title(value) })),
        dynamicTitle: true,
      },
    },
    mode: {
      description: 'Colour mode',
      toolbar: {
        title: 'Mode',
        icon: 'mirror',
        items: themes.modes.map((value) => ({ value, title: title(value) })),
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { brand: themes.defaultBrand, mode: themes.defaultMode },
  decorators: [withTheme],
  parameters: {
    backgrounds: { disable: true },
    layout: 'padded',
    a11y: { test: 'todo' },
    controls: { matchers: { color: /(background|color)$/i } },
  },
};

export default preview;
