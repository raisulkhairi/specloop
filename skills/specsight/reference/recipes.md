# Recipes

How to build commonly requested content. All files are written to `.specsight/` at the project root.

## Principles of a good diagram

- **Basic flowchart shapes:** `terminal` for Start/End, `process` for steps, `decision` for yes/no questions, `io` for user input/output.
- **A decision** has exactly two labeled outgoing edges (`Yes`/`No`).
- **Labels** are short and concrete. Aim for 5–15 nodes per canvas; split large processes across several canvases and link them with `#/f/...` links in a Doc.
- **Colors carry meaning**; use them consistently:
  - success path green `#10b981`,
  - errors red `#ef4444`,
  - external systems cyan `#06b6d4`.
- **Dashed lines** (`"dashed": true`) for optional, async, or background flows.
- **Pick the diagram type that fits the content:**
  - sequence for "who calls whom" over time (API request/response, OAuth, payment callbacks, queues),
  - swimlane for processes involving several roles (customer/system/admin),
  - frame for grouping architecture layers.
- **When changing an existing diagram:** read the latest file, reuse existing node ids, and keep any `position` and `width`/`height` the developer has set.

## Feature flow

1. Read the feature's code (routes, handlers, components) so the flow matches the implementation, not a guess.
2. Write `flows/<feature>.canvas.json` without positions. For example:

```json
{
  "specsight": 1,
  "name": "Checkout",
  "nodes": [
    { "id": "start", "type": "shape", "data": { "shape": "terminal", "label": "Cart" } },
    { "id": "address", "type": "shape", "data": { "shape": "io", "label": "Enter address & courier" } },
    { "id": "stock", "type": "shape", "data": { "shape": "decision", "label": "Enough stock?" } },
    { "id": "pay", "type": "shape", "data": { "shape": "process", "label": "Create invoice & pay" } },
    { "id": "out_of_stock", "type": "shape", "data": { "shape": "display", "label": "Show out of stock", "color": "#ef4444" } },
    { "id": "done", "type": "shape", "data": { "shape": "terminal", "label": "Order created", "color": "#10b981" } }
  ],
  "edges": [
    { "id": "e1", "source": "start", "target": "address" },
    { "id": "e2", "source": "address", "target": "stock" },
    { "id": "e3", "source": "stock", "target": "pay", "label": "Yes" },
    { "id": "e4", "source": "stock", "target": "out_of_stock", "label": "No" },
    { "id": "e5", "source": "pay", "target": "done" }
  ]
}
```

## PRD

The file `docs/prd-<feature>.md` has these sections:
- goals,
- users,
- flow (embed the flow),
- requirements (checklist),
- API (embed API contracts),
- data (embed ERD tables),
- acceptance criteria (table),
- out of scope.

````markdown
# PRD: Checkout

## Goals

Customers can complete a purchase from the cart on a single page.

## Flow

```embed
doc: flows/checkout.canvas.json
```

## Requirements

- [ ] Saved addresses can be selected again
- [ ] Stock is re-checked before the invoice is created

## Acceptance criteria

| Case | Result |
| --- | --- |
| Enough stock | Invoice created, customer redirected to payment |
| Out of stock | <span style="color:#ef4444">Out of stock</span> message, cart unchanged |

## Out of scope

- Vouchers and points
````

## Design system

The file `design-system.md` holds token tables and code blocks. Take the values from the code (CSS variables, Tailwind config, theme); don't make them up.

````markdown
# Design system

## Colors

| Token | Value | Usage |
| --- | --- | --- |
| `primary` | `#7c3aed` | Primary buttons, links |
| `danger` | `#ef4444` | Errors, destructive actions |

## Typography

| Token | Size | Weight | Line height |
| --- | --- | --- | --- |
| `heading-1` | 32px | 700 | 1.2 |
| `body` | 15px | 400 | 1.6 |

## Spacing

```css
--space-1: 4px;
--space-2: 8px;
--space-4: 16px;
```

## Components

| Component | Variants | Notes |
| --- | --- | --- |
| Button | primary, secondary, danger | 36px tall, 8px radius |
````

## ERD from a schema

Read the schema (SQL migrations, Prisma, ORM models), then write `data/erd.canvas.json`:
- one `table` node per table, with id `tbl_<name>`,
- one edge per foreign key with `relation` and `sourceColumn`/`targetColumn` (`c_<column name>`); it points from the table holding the FK to the referenced table,
- use table names and types exactly as in the schema.

```json
{
  "specsight": 1,
  "name": "ERD",
  "nodes": [
    { "id": "tbl_users", "type": "table", "data": { "name": "users", "columns": [
      { "name": "id", "type": "bigserial", "pk": true },
      { "name": "email", "type": "varchar(255)", "unique": true }
    ] } },
    { "id": "tbl_orders", "type": "table", "data": { "name": "orders", "columns": [
      { "name": "id", "type": "bigserial", "pk": true },
      { "name": "user_id", "type": "bigint", "fk": true },
      { "name": "total", "type": "numeric(12,2)" }
    ] } }
  ],
  "edges": [
    { "id": "fk_orders_user", "source": "tbl_orders", "target": "tbl_users", "data": { "relation": "n-1", "sourceColumn": "c_user_id", "targetColumn": "c_id" } }
  ]
}
```

## API contract from routes

Read the route definitions and their validation, then write `api/<module>.canvas.json`:
- one `api` node per endpoint, with id `api_<name>`,
- realistic example bodies that match the validation,
- responses for the success and error statuses the code actually returns.

Group endpoints per module with a `frame`, then embed each endpoint in the PRD.

## Sequence for integrations

Use a `sequence` node with a Mermaid `data.source` (see canvas-format.md) for flows like OAuth login, payment webhooks, or queue workers. One sequence per scenario. Use `alt`/`else` for error branches.
