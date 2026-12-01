# Design system

## Colors

| Token | Value | Usage |
| --- | --- | --- |
| `primary` | <span style="color:#7c3aed">■</span> `#7c3aed` | Primary buttons, links |
| `success` | <span style="color:#10b981">■</span> `#10b981` | Success states |
| `danger` | <span style="color:#ef4444">■</span> `#ef4444` | Errors, destructive actions |

## Typography

| Token | Size | Weight | Line height |
| --- | --- | --- | --- |
| `heading-1` | 32px | 700 | 1.2 |
| `body` | 15px | 400 | 1.6 |

## Spacing

```css
--space-1: 4px;
--space-2: 8px;
--space-3: 16px;
```

## Components

| Component | Variants | Notes |
| --- | --- | --- |
| Button | primary, secondary, danger | 36px tall, 8px radius, full width on mobile |
| Input | default, error, disabled | 40px tall, error text in `danger` below the field |
| Badge | neutral, success, danger | Pill shape, 12px text |
| Card | default | White, 1px border, 12px radius, 20px padding |

> Use one primary button per screen. Destructive actions use the `danger` variant and always ask for confirmation.

See the components in use on the [checkout mockup](#/f/frontend/checkout-mockup.canvas.json).
