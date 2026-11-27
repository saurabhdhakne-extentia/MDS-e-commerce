import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button, type ButtonSize, type ButtonVariant } from '@saurabhdhakne-extentia/ui';

const variants: ButtonVariant[] = ['primary', 'secondary', 'ghost'];
const sizes: ButtonSize[] = ['sm', 'md', 'lg'];

const meta = {
  title: 'Components/Button',
  component: Button,
  tags: ['autodocs'],
  args: { children: 'Add to cart', variant: 'primary', size: 'md' },
  argTypes: {
    variant: { control: 'inline-radio', options: variants },
    size: { control: 'inline-radio', options: sizes },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

const Row = ({ children }: { children: React.ReactNode }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--spacing-gap-space-gap-md)' }}>{children}</div>
);

// Variants
export const Primary: Story = {};
export const Secondary: Story = { args: { variant: 'secondary' } };
export const Ghost: Story = { args: { variant: 'ghost' } };

// Sizes
export const Sizes: Story = {
  render: (args) => (
    <Row>
      {sizes.map((size) => (
        <Button key={size} {...args} size={size}>
          Size {size}
        </Button>
      ))}
    </Row>
  ),
};

export const FullWidth: Story = { args: { fullWidth: true } };

// States, for every variant
const stateStory = (state: Partial<React.ComponentProps<typeof Button>>, pseudo?: Record<string, boolean>): Story => ({
  render: (args) => (
    <Row>
      {variants.map((variant) => (
        <Button key={variant} {...args} {...state} variant={variant}>
          {variant}
        </Button>
      ))}
    </Row>
  ),
  parameters: pseudo ? { pseudo } : {},
});

export const Hover = stateStory({}, { hover: true });
export const FocusVisible = stateStory({}, { focusVisible: true });
export const Active = stateStory({}, { active: true });
export const Disabled = stateStory({ disabled: true });
export const Loading = stateStory({ loading: true });
