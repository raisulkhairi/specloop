# PRD: Checkout

<p align="center"><span style="color:#958da1">Sample PRD showing every Specsight element: flowchart, swimlane, sequence, API contract, ERD, architecture, image.</span></p>

## Goals

Customers can go from cart to a confirmed, paid order on a single page, <u>without double charges or overselling</u>.

> **Success metric:** checkout completion rate rises from 62% to <span style="font-size:18px">**75%**</span> within one quarter.

## Users

| User | Need |
| --- | --- |
| Signed-in customer | Reuse saved addresses, pay quickly |
| Guest | Check out with just an email |
| Warehouse staff | Receive only orders that are paid |

## Screens

```embed
doc: frontend/checkout-mockup.canvas.json
node: mockup
```

Notes and open questions are on the [mockup canvas](#/f/frontend/checkout-mockup.canvas.json). Components follow the [design system](#/f/docs/design-system.md).

## Flow

```embed
doc: flows/checkout.canvas.json
```

Fulfillment after payment crosses three roles:

```embed
doc: flows/fulfillment.canvas.json
```

## Payment sequence

```embed
doc: sequences/payment.canvas.json
node: seq_pay
```

After `order.paid`, the [fulfilment worker](#/f/sequences/payment.canvas.json?node=seq_fulfil) takes over.

## API

```embed
doc: api/orders.canvas.json
node: api_create_order
```

Example request:

```json
{
  "address_id": 42,
  "courier": "regular",
  "items": [{ "product_id": 7, "qty": 2 }]
}
```

Send the same `Idempotency-Key` header when retrying. <mark style="background:#fde68a">A retry with a different key creates a second order.</mark>

```embed
doc: api/orders.canvas.json
node: api_payment_webhook
```

Other endpoints: [Get order](#/f/api/orders.canvas.json?node=api_get_order), [Cancel order](#/f/api/orders.canvas.json?node=api_cancel_order).

## Data

```embed
doc: data/erd.canvas.json
```

## Architecture

```embed
doc: architecture/system.canvas.json
```

## Frontend data flow

How an order travels from `GET /api/v1/orders/{id}` to `<OrderSummary />`: validated with a schema, mapped to a domain model, cached, then formatted for display. Full canvas: [order data flow](#/f/frontend/order-data-flow.canvas.json).

```embed
doc: frontend/order-data-flow.canvas.json
node: seq_load
```

| Layer | File | Data in | Data out |
| --- | --- | --- | --- |
| Network | `api/client.ts` | HTTP response | `unknown` JSON |
| Validate | `api/orders.schema.ts` | `unknown` | `OrderDto` |
| Map | `domain/order.ts` | `OrderDto` | `Order` |
| State | `orders/useOrder.ts` | `Order` | cached `Order` |
| View model | `orders/orderView.ts` | `Order` | `OrderView` |
| Component | `orders/OrderSummary.tsx` | `OrderView` | UI |

## Requirements

- [x] Stock is reserved when the order is created and released after 15 minutes
- [x] `Idempotency-Key` prevents duplicate orders on retry
- [ ] Webhook signature is verified before updating the order
- [ ] Saved addresses can be selected again
- [ ] Guest checkout with email only

## Acceptance criteria

| Case | Result |
| --- | --- |
| Enough stock, payment settles | Order <span style="color:#10b981">paid</span>, warehouse notified |
| Item out of stock | `409 OUT_OF_STOCK`, cart unchanged |
| Payment expires | Order <span style="color:#ef4444">expired</span>, stock released |
| Same request sent twice | One order created |

## Rollout

1. Internal testing with the payment gateway sandbox
   - Settle, expire and duplicate-webhook cases
   - Load test: 50 orders per second for 10 minutes
2. Release to 10% of signed-in customers
3. Release to everyone, including guest checkout

---

## Out of scope

- Returns and refunds: covered by the [returns & refunds flow](#/f/flows/refund.canvas.json)
- Vouchers and loyalty points
- Split shipments
