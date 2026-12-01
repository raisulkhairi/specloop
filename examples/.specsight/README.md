# Example project: Shop

<p align="center"><span style="color:#958da1">A small online shop, documented with every Specsight element. Start here.</span></p>

## Documents

| Doc | What it covers |
| --- | --- |
| [PRD: Checkout](#/f/docs/prd-checkout.md) | Cart to paid order: flow, swimlane, sequences, API, ERD, architecture, mockup |
| [PRD: Login](#/f/docs/prd-auth.md) | Sign-in, token refresh, rate limiting |
| [Design system](#/f/docs/design-system.md) | Colors, typography, spacing, components |

## Canvases

| Folder | Canvas | Shows |
| --- | --- | --- |
| `flows/` | [Login](#/f/flows/login.canvas.json), [Checkout](#/f/flows/checkout.canvas.json) | Flowcharts with decisions, a sticky note and a comment |
| `flows/` | [Fulfillment](#/f/flows/fulfillment.canvas.json) | Swimlane across customer, system and warehouse |
| `flows/` | [Returns & refunds](#/f/flows/refund.canvas.json) | The less common flowchart shapes: manual input, document, delay, merge, connector, off-page, annotation |
| `sequences/` | [Payment](#/f/sequences/payment.canvas.json), [Auth](#/f/sequences/auth.canvas.json) | Sequence diagrams with `alt` blocks |
| `api/` | [Orders](#/f/api/orders.canvas.json), [Auth](#/f/api/auth.canvas.json) | API contracts grouped in frames |
| `data/` | [ERD](#/f/data/erd.canvas.json) | Tables with keys and relations |
| `architecture/` | [System](#/f/architecture/system.canvas.json) | Services, frames, a folder tree and config code |
| `frontend/` | [Order data flow](#/f/frontend/order-data-flow.canvas.json) | Code blocks connected into a data pipeline |
| `frontend/` | [Checkout mockup](#/f/frontend/checkout-mockup.canvas.json) | An image with notes and a comment |

## Try it

1. Open a canvas, move a node, and check that the `.canvas.json` file changes.
2. Leave a comment on any element, then ask Claude to "check my comments in Specsight".
3. Edit a canvas that a Doc embeds, and watch the embed update.
