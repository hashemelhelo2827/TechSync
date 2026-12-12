// Rules the company pages share.

// Supplier functionality 5 (report §2.4): a part is low once its stock is at or below its reorder level.
export const isLow = (item) => item.stock_qty <= item.reorder_level

// An order moves placed -> shipped -> delivered; only a placed order can be cancelled (DECISIONS D-035).
export const NEXT_ORDER_STEPS = { placed: ['shipped', 'cancelled'], shipped: ['delivered'] }

// Orders that still need the company to act.
export const isOpenOrder = (order) => order.status in NEXT_ORDER_STEPS
