// Shared read shapes for the job loop (docs/api/CONTRACT.md "Job loop").
//
// One batched loader behind RequestSummary/RequestDetail and the technician
// card, so a list costs a handful of queries instead of one per row. The
// shapes mirror the fake API exactly (`client/src/mocks/handlers/jobs.js`):
// same fields, same derived values (accepted price, live payment, free slot).

import { pool } from '../db/pool.js';

/** The id of the technician on a request: the accepted bid's, else the booked slot's. */
export const TECHNICIAN_OF = `
  coalesce(
    (SELECT technician_id FROM bids
     WHERE request_id = service_requests.service_request_id AND status = 'accepted'),
    (SELECT technician_id FROM technician_slots
     WHERE slot_id = service_requests.slot_id))`;

/** A slot with a request on it is booked; a blocked or past slot is not free. */
export const FREE_SLOT = `
  NOT is_blocked
  AND start_time > now()
  AND NOT EXISTS (SELECT 1 FROM service_requests WHERE slot_id = technician_slots.slot_id)`;

const personOf = (row) =>
  row
    ? {
        user_id: row.user_id,
        user_type: row.user_type,
        first_name: row.first_name,
        last_name: row.last_name,
      }
    : null;

/**
 * Everything the summaries and details of `rows` need, loaded in a few queries.
 * Returns a builder: `summary(row, { forOutsider })` and `detail(row, viewer)`.
 */
export async function requestViews(rows, db = pool) {
  const requestIds = rows.map((r) => r.service_request_id);
  const serviceIds = [...new Set(rows.map((r) => r.service_id))];
  const slotIds = [...new Set(rows.map((r) => r.slot_id).filter((v) => v != null))];
  const assetIds = [...new Set(rows.map((r) => r.asset_id).filter((v) => v != null))];

  // Sequential on purpose: `db` may be one transaction client, and a single
  // pg client cannot run concurrent queries.
  const services = await query(db, 'SELECT s.*, c.name AS category_name FROM services s JOIN categories c ON c.category_id = s.category_id WHERE s.service_id = ANY($1)', [serviceIds]);
  const assets = assetIds.length
    ? await query(
        db,
        `SELECT a.asset_id,
                CASE WHEN v.asset_id IS NOT NULL THEN 'vehicle' ELSE 'household' END AS asset_type,
                coalesce(v.make, a.brand) AS brand,
                coalesce(a.model, v.model) AS model,
                v.year, v.plate_number,
                h.appliance_type
         FROM assets a
         LEFT JOIN vehicles v ON v.asset_id = a.asset_id
         LEFT JOIN household_assets h ON h.asset_id = a.asset_id
         WHERE a.asset_id = ANY($1)`,
        [assetIds],
      )
    : { rows: [] };
  const acceptedBids = await query(db, "SELECT * FROM bids WHERE request_id = ANY($1) AND status = 'accepted'", [requestIds]);
  const bidCounts = await query(db, "SELECT request_id, count(*)::int AS n FROM bids WHERE request_id = ANY($1) AND status <> 'rejected' GROUP BY request_id", [requestIds]);
  const slots = await query(db, 'SELECT slot_id, technician_id, start_time, end_time FROM technician_slots WHERE slot_id = ANY($1)', [slotIds]);
  const payments = await query(db, "SELECT DISTINCT ON (service_request_id) * FROM payments WHERE service_request_id = ANY($1) AND status <> 'refunded' ORDER BY service_request_id, payment_id", [requestIds]);
  const allLatestPayments = await query(db, 'SELECT DISTINCT ON (service_request_id) * FROM payments WHERE service_request_id = ANY($1) ORDER BY service_request_id, payment_id DESC', [requestIds]);
  const invoices = await query(db, 'SELECT * FROM invoices WHERE request_id = ANY($1)', [requestIds]);
  const reviews = await query(db, 'SELECT * FROM reviews WHERE service_request_id = ANY($1)', [requestIds]);

  const serviceById = new Map(services.rows.map((s) => [s.service_id, s]));
  const assetById = new Map(
    assets.rows.map((a) => {
      const label =
        a.asset_type === 'vehicle'
          ? ([a.brand, a.model, a.year].filter(Boolean).join(' ') || 'Vehicle') +
            (a.plate_number ? ` · ${a.plate_number}` : '')
          : [a.appliance_type, a.brand, a.model].filter(Boolean).join(' · ') || 'Appliance';
      return [
        Number(a.asset_id),
        {
          asset_id: Number(a.asset_id),
          asset_type: a.asset_type,
          label,
          brand: a.brand,
          model: a.model,
          year: a.year,
          plate_number: a.plate_number,
          appliance_type: a.appliance_type,
        },
      ];
    }),
  );
  const acceptedByRequest = new Map(acceptedBids.rows.map((b) => [b.request_id, b]));
  const countByRequest = new Map(bidCounts.rows.map((b) => [b.request_id, b.n]));
  const slotById = new Map(slots.rows.map((s) => [s.slot_id, s]));
  const paymentByRequest = new Map(payments.rows.map((p) => [p.service_request_id, p]));
  const latestPaymentByRequest = new Map(allLatestPayments.rows.map((p) => [p.service_request_id, p]));
  const invoiceByRequest = new Map(invoices.rows.map((i) => [i.request_id, i]));
  const reviewsByRequest = new Map();
  for (const review of reviews.rows) {
    const list = reviewsByRequest.get(review.service_request_id) ?? [];
    list.push(review);
    reviewsByRequest.set(review.service_request_id, list);
  }

  const personIds = new Set();
  for (const r of rows) {
    personIds.add(r.customer_id);
    personIds.add(acceptedByRequest.get(r.service_request_id)?.technician_id);
    personIds.add(slotById.get(r.slot_id)?.technician_id);
  }
  const persons = await loadPersons(db, [...personIds].filter((v) => v != null));

  const technicianIdOf = (r) =>
    acceptedByRequest.get(r.service_request_id)?.technician_id ??
    slotById.get(r.slot_id)?.technician_id ??
    null;

  const discountByPayment = new Map();
  const discountPaymentIds = [
    ...new Set([
      ...[...paymentByRequest.values()].map((p) => p.payment_id),
      ...[...latestPaymentByRequest.values()].map((p) => p.payment_id),
    ]),
  ];
  if (discountPaymentIds.length > 0) {
    const discounts = await paymentDiscounts(db, discountPaymentIds);
    for (const [paymentId, discount] of discounts) discountByPayment.set(paymentId, discount);
  }

  function summary(r, { forOutsider = false } = {}) {
    const service = serviceById.get(r.service_id);
    const asset = r.asset_id ? assetById.get(Number(r.asset_id)) ?? null : null;
    const slot = r.slot_id ? slotById.get(r.slot_id) : null;
    const payment =
      paymentByRequest.get(r.service_request_id) ??
      (r.status === 'cancelled' ? latestPaymentByRequest.get(r.service_request_id) ?? null : null);
    const out = {
      ...r,
      service: {
        service_id: service.service_id,
        name: service.name,
        category: service.category_name,
        base_price: service.base_price,
      },
      asset,
      customer: personOf(persons.get(r.customer_id)),
      technician: personOf(persons.get(technicianIdOf(r))),
      accepted_price: acceptedByRequest.get(r.service_request_id)?.proposed_price ?? null,
      bid_count: countByRequest.get(r.service_request_id) ?? 0,
      payment_status: payment?.status ?? null,
      has_invoice: invoiceByRequest.has(r.service_request_id),
      reviewed: (reviewsByRequest.get(r.service_request_id) ?? []).some(
        (v) => v.reviewer_id === r.customer_id,
      ),
      slot: slot
        ? { slot_id: slot.slot_id, start_time: slot.start_time, end_time: slot.end_time }
        : null,
    };
    if (forOutsider) out.location_street = null;
    return out;
  }

  return { summary, technicianIdOf, paymentByRequest, latestPaymentByRequest, invoiceByRequest, reviewsByRequest, discountByPayment, acceptedByRequest };
}

/** RequestDetail: the summary plus events, visible bids, payment, invoice, review. */
export async function requestDetail(row, viewer, db = pool) {
  const views = await requestViews([row], db);
  const seesAll = viewer.user_id === row.customer_id || viewer.user_type === 'staff';
  const onJob = views.technicianIdOf(row) === viewer.user_id;

  const eventsResult = await db.query(
    'SELECT * FROM request_events WHERE request_id = $1 ORDER BY happened_at, event_id',
    [row.service_request_id],
  );
  const bidsResult = await db.query(
    'SELECT * FROM bids WHERE request_id = $1 ORDER BY bid_id',
    [row.service_request_id],
  );

  const bidderIds = bidsResult.rows.map((b) => b.technician_id);
  const persons = await loadPersons(db, [
    ...new Set([
      ...eventsResult.rows.map((e) => e.actor_user_id),
      ...bidderIds,
    ].filter((v) => v != null)),
  ]);
  const techRows = new Map(
    (
      await db.query('SELECT user_id, rating_cache, years_of_experience FROM technicians WHERE user_id = ANY($1)', [
        bidderIds,
      ])
    ).rows.map((t) => [t.user_id, t]),
  );

  const payment = views.paymentByRequest.get(row.service_request_id) ?? null;
  const review = (views.reviewsByRequest.get(row.service_request_id) ?? []).find(
    (v) => v.reviewer_id === row.customer_id,
  );

  return {
    ...views.summary(row, { forOutsider: !seesAll && !onJob }),
    events: eventsResult.rows.map((e) => ({
      event_id: e.event_id,
      status: e.status,
      happened_at: e.happened_at,
      actor: personOf(persons.get(e.actor_user_id)),
    })),
    bids: bidsResult.rows
      .filter((b) => seesAll || b.technician_id === viewer.user_id)
      .map((b) => {
        const tech = techRows.get(b.technician_id);
        return {
          ...b,
          technician: {
            ...personOf(persons.get(b.technician_id)),
            is_verified: persons.get(b.technician_id)?.is_verified ?? null,
            rating_cache: tech?.rating_cache ?? null,
            years_of_experience: tech?.years_of_experience ?? null,
          },
        };
      }),
    payment: payment
      ? {
          payment_id: payment.payment_id,
          amount: payment.amount,
          discount: views.discountByPayment.get(payment.payment_id) ?? 0,
          method: payment.method,
          status: payment.status,
          reference_number: payment.reference_number ?? null,
          created_at: payment.created_at,
        }
      : null,
    invoice: views.invoiceByRequest.get(row.service_request_id) ?? null,
    review: review
      ? {
          review_id: review.review_id,
          rating: review.rating,
          comment: review.comment,
          review_date: review.review_date,
        }
      : null,
  };
}

/** The technician on one request, for services that must act on the job. */
export async function technicianIdFor(db, row) {
  const { rows } = await db.query(
    `SELECT ${TECHNICIAN_OF} AS technician_id
     FROM service_requests WHERE service_request_id = $1`,
    [row.service_request_id],
  );
  return rows[0]?.technician_id ?? null;
}

export async function loadPersons(db, ids) {
  if (!ids.length) return new Map();
  const { rows } = await db.query(
    'SELECT user_id, user_type, first_name, last_name, is_verified FROM users WHERE user_id = ANY($1)',
    [ids],
  );
  return new Map(rows.map((u) => [u.user_id, u]));
}

/**
 * The buyer's discount on each payment: the fulfilled non-payout redemption's
 * `discount_egp`, capped at the payment amount (D-075). A payment can also
 * carry the paid company's payout bonus; that is `bonus`, not discount.
 */
export async function paymentDiscounts(db, paymentIds) {
  const out = new Map(paymentIds.map((id) => [id, 0]));
  if (!paymentIds.length) return out;

  const { rows } = await db.query(
    `SELECT r.payment_id, w.discount_egp
     FROM redemptions r
     JOIN rewards w ON w.reward_id = r.reward_id
     WHERE r.payment_id = ANY($1) AND r.status = 'fulfilled' AND w.applies_to <> 'payouts'`,
    [paymentIds],
  );
  const amounts = new Map(
    (
      await db.query('SELECT payment_id, amount FROM payments WHERE payment_id = ANY($1)', [
        paymentIds,
      ])
    ).rows.map((p) => [p.payment_id, p.amount]),
  );
  for (const row of rows) {
    out.set(row.payment_id, Math.min(Number(row.discount_egp), Number(amounts.get(row.payment_id) ?? 0)));
  }
  return out;
}

/** The payout bonus a payment carried (D-076), or 0. */
export async function paymentBonuses(db, paymentIds) {
  const out = new Map(paymentIds.map((id) => [id, 0]));
  if (!paymentIds.length) return out;

  const { rows } = await db.query(
    `SELECT r.payment_id, w.discount_egp
     FROM redemptions r
     JOIN rewards w ON w.reward_id = r.reward_id
     WHERE r.payment_id = ANY($1) AND r.status = 'fulfilled' AND w.applies_to = 'payouts'`,
    [paymentIds],
  );
  for (const row of rows) out.set(row.payment_id, Number(row.discount_egp));
  return out;
}

async function query(db, text, params) {
  return db.query(text, params);
}

/** An order as its buyer sees it: seller, lines, and the settling payment. */
export async function buyerOrder(db, order) {
  const items = await db.query(
    `SELECT i.part_id, p.name, i.qty, i.unit_price_at_order
     FROM order_items i JOIN parts p ON p.part_id = i.part_id
     WHERE i.order_id = $1 ORDER BY i.part_id`,
    [order.order_id],
  );
  const comp = await db.query('SELECT user_id, company_name FROM companies WHERE user_id = $1', [
    order.company_id,
  ]);
  const payment = await db.query(
    'SELECT payment_id, method, status, reference_number FROM payments WHERE order_id = $1 ORDER BY payment_id LIMIT 1',
    [order.order_id],
  );

  let paymentView = null;
  if (payment.rows[0]) {
    const discounts = await paymentDiscounts(db, [payment.rows[0].payment_id]);
    paymentView = {
      payment_id: payment.rows[0].payment_id,
      method: payment.rows[0].method,
      status: payment.rows[0].status,
      reference_number: payment.rows[0].reference_number ?? null,
      discount: discounts.get(payment.rows[0].payment_id) ?? 0,
    };
  }

  return {
    ...order,
    company: {
      user_id: order.company_id,
      company_name: comp.rows[0]?.company_name ?? null,
    },
    items: items.rows,
    payment: paymentView,
  };
}
