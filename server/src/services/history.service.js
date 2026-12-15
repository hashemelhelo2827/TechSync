// Payment and order history for customers and technicians (Customer
// functionality 9, Technician 8; docs/api/CONTRACT.md "Account").
//
// Shapes mirror the fake API's account handlers: each payment carries its
// `direction`, the `subject` it settles, its invoice (for a job) and its
// reward `discount`; each order carries its company, lines and payment.

import { pool } from '../db/pool.js';
import { loadPersons, paymentDiscounts } from './views.js';

export async function listMyPayments(user) {
  const { rows: payments } = await pool.query(
    `SELECT * FROM payments
     WHERE payer_user_id = $1 OR payee_technician_id = $1
     ORDER BY created_at DESC, payment_id DESC`,
    [user.user_id],
  );
  if (!payments.length) return { payments: [] };

  const requestIds = [
    ...new Set(payments.map((p) => p.service_request_id).filter((v) => v != null)),
  ];
  const orderIds = [...new Set(payments.map((p) => p.order_id).filter((v) => v != null))];

  const [requests, orders, discounts] = await Promise.all([
    requestIds.length
      ? pool.query(
          `SELECT r.service_request_id, s.name AS service_name, r.customer_id
           FROM service_requests r
           JOIN services s ON s.service_id = r.service_id
           WHERE r.service_request_id = ANY($1)`,
          [requestIds],
        )
      : { rows: [] },
    orderIds.length
      ? pool.query(
          `SELECT o.order_id, c.company_name
           FROM orders o JOIN companies c ON c.user_id = o.company_id
           WHERE o.order_id = ANY($1)`,
          [orderIds],
        )
      : { rows: [] },
    paymentDiscounts(pool, payments.map((p) => p.payment_id)),
  ]);

  const requestById = new Map(requests.rows.map((r) => [r.service_request_id, r]));
  const orderById = new Map(orders.rows.map((o) => [o.order_id, o]));

  const invoiceByRequest = new Map();
  if (requestIds.length) {
    const { rows } = await pool.query(
      'SELECT invoice_id, request_id, amount, status, submitted_at FROM invoices WHERE request_id = ANY($1)',
      [requestIds],
    );
    for (const inv of rows) invoiceByRequest.set(inv.request_id, inv);
  }

  const counterpartIds = payments
    .map((p) =>
      p.service_request_id
        ? p.payer_user_id === user.user_id
          ? p.payee_technician_id
          : p.payer_user_id
        : null,
    )
    .filter((v) => v != null);
  const persons = await loadPersons(pool, counterpartIds);

  const person = (id) => {
    const u = persons.get(id);
    return u
      ? {
          user_id: u.user_id,
          user_type: u.user_type,
          first_name: u.first_name,
          last_name: u.last_name,
        }
      : null;
  };

  return {
    payments: payments.map((p) => {
      const outgoing = p.payer_user_id === user.user_id;
      let subject;
      let invoice = null;
      if (p.service_request_id) {
        const r = requestById.get(p.service_request_id);
        subject = {
          type: 'request',
          id: p.service_request_id,
          name: r?.service_name ?? null,
          counterpart: person(outgoing ? p.payee_technician_id : p.payer_user_id),
        };
        const inv = invoiceByRequest.get(p.service_request_id);
        invoice = inv
          ? {
              invoice_id: inv.invoice_id,
              amount: inv.amount,
              status: inv.status,
              submitted_at: inv.submitted_at,
            }
          : null;
      } else {
        subject = {
          type: 'order',
          id: p.order_id,
          name: orderById.get(p.order_id)?.company_name ?? null,
          counterpart: null,
        };
      }
      return {
        ...p,
        discount: discounts.get(p.payment_id) ?? 0,
        direction: outgoing ? 'out' : 'in',
        subject,
        invoice,
      };
    }),
  };
}

export async function listMyOrders(user) {
  const { rows: orders } = await pool.query(
    `SELECT * FROM orders WHERE placed_by_user_id = $1
     ORDER BY order_date DESC, order_id DESC`,
    [user.user_id],
  );
  if (!orders.length) return { orders: [] };

  const orderIds = orders.map((o) => o.order_id);
  const [items, payments] = await Promise.all([
    pool.query(
      `SELECT i.order_id, i.part_id, p.name, i.qty, i.unit_price_at_order
       FROM order_items i JOIN parts p ON p.part_id = i.part_id
       WHERE i.order_id = ANY($1) ORDER BY i.part_id`,
      [orderIds],
    ),
    pool.query(
      `SELECT DISTINCT ON (order_id) payment_id, order_id, method, status
       FROM payments WHERE order_id = ANY($1) ORDER BY order_id, payment_id`,
      [orderIds],
    ),
  ]);

  const companyIds = [...new Set(orders.map((o) => o.company_id))];
  const { rows: companies } = await pool.query(
    'SELECT user_id, company_name FROM companies WHERE user_id = ANY($1)',
    [companyIds],
  );
  const companyById = new Map(companies.map((c) => [c.user_id, c]));
  const paymentByOrder = new Map(payments.rows.map((p) => [p.order_id, p]));
  const discounts = await paymentDiscounts(
    pool,
    payments.rows.map((p) => p.payment_id),
  );

  const itemsByOrder = new Map();
  for (const item of items.rows) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push({
      part_id: item.part_id,
      name: item.name,
      qty: item.qty,
      unit_price_at_order: item.unit_price_at_order,
    });
    itemsByOrder.set(item.order_id, list);
  }

  return {
    orders: orders.map((o) => {
      const payment = paymentByOrder.get(o.order_id);
      return {
        ...o,
        company: {
          user_id: o.company_id,
          company_name: companyById.get(o.company_id)?.company_name ?? null,
        },
        items: itemsByOrder.get(o.order_id) ?? [],
        payment: payment
          ? {
              payment_id: payment.payment_id,
              method: payment.method,
              status: payment.status,
              discount: discounts.get(payment.payment_id) ?? 0,
            }
          : null,
      };
    }),
  };
}
