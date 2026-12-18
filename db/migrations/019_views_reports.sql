-- 019: the eleven report views (PLAN.md §3.3; docs/api/CONTRACT.md "Reports";
-- served by GET /reports, /reports/managerial/:key, /reports/detailed/:key).
--
-- Managerial views (1-8) aggregate per UTC day (`day`), with count, sum, min
-- and max per group, because every report takes `?from=` and `?to=` days and
-- a view cannot take parameters (D-092). The API keeps the days in range and
-- folds the groups together: counts and sums add, min and max take the
-- extreme, an average is sum / count. Detailed views (9-11) are one row per
-- line, job or ledger entry, as the page shows them.
--
-- Days are UTC, as the fake API's ISO-string comparison is
-- (client/src/mocks/handlers/reports.js), so both answer the same range.

-- A report names a company by `company_name` and a person by first and last
-- name (CONTRACT.md "Reports": name).

-- 1. Revenue: money that moved (held or released payments), by day and kind.
CREATE VIEW v_rep_revenue AS
SELECT (p.created_at AT TIME ZONE 'UTC')::date                  AS day,
       to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM')       AS month,
       CASE WHEN p.service_request_id IS NOT NULL THEN 'services' ELSE 'parts' END AS kind,
       count(*)::int                                             AS payments,
       sum(p.amount)                                             AS total,
       min(p.amount)                                             AS min_amount,
       max(p.amount)                                             AS max_amount
FROM payments p
WHERE p.status IN ('held', 'released')
GROUP BY 1, 2, 3;

-- 2. Jobs: requests per status, and the hours from the first `open` event to
-- the `completed` event for completed ones.
CREATE VIEW v_rep_jobs AS
WITH hours AS (
    SELECT r.service_request_id,
           extract(epoch FROM (
               (SELECT min(e.happened_at) FROM request_events e
                WHERE e.request_id = r.service_request_id AND e.status = 'completed')
             - (SELECT min(e.happened_at) FROM request_events e
                WHERE e.request_id = r.service_request_id AND e.status = 'open')
           )) / 3600.0 AS h
    FROM service_requests r
    WHERE r.status = 'completed'
)
SELECT (r.created_at AT TIME ZONE 'UTC')::date AS day,
       r.status,
       count(*)::int                            AS requests,
       count(h.h)::int                          AS completed_jobs,
       sum(h.h)                                 AS sum_hours,
       min(h.h)                                 AS min_hours,
       max(h.h)                                 AS max_hours
FROM service_requests r
LEFT JOIN hours h ON h.service_request_id = r.service_request_id
GROUP BY 1, 2;

-- 3. Ratings: per day and reviewed technician (NULL for the other subjects).
CREATE VIEW v_rep_ratings AS
SELECT (v.review_date AT TIME ZONE 'UTC')::date AS day,
       v.technician_id,
       tu.first_name || ' ' || tu.last_name      AS technician_name,
       count(*)::int                             AS reviews,
       sum(v.rating)::int                        AS sum_rating,
       min(v.rating)::int                        AS min_rating,
       max(v.rating)::int                        AS max_rating
FROM reviews v
LEFT JOIN users tu ON tu.user_id = v.technician_id
GROUP BY 1, 2, 3;

-- 4. Bids: one row per request that has bids, dated by the request.
CREATE VIEW v_rep_bids AS
SELECT (r.created_at AT TIME ZONE 'UTC')::date               AS day,
       r.service_request_id,
       s.name                                                 AS service,
       count(*)::int                                          AS bids,
       count(*) FILTER (WHERE b.status = 'accepted')::int     AS accepted,
       sum(b.proposed_price)                                  AS sum_price,
       min(b.proposed_price)                                  AS min_price,
       max(b.proposed_price)                                  AS max_price
FROM bids b
JOIN service_requests r ON r.service_request_id = b.request_id
JOIN services s ON s.service_id = r.service_id
GROUP BY 1, 2, 3;

-- 5. Users: counts per sign-up day, type, governorate and state.
CREATE VIEW v_rep_users AS
SELECT (u.created_at AT TIME ZONE 'UTC')::date         AS day,
       u.user_type,
       coalesce(u.address_governorate, 'Not given')     AS governorate,
       u.is_verified,
       u.is_active,
       count(*)::int                                     AS users
FROM users u
GROUP BY 1, 2, 3, 4, 5;

-- 6. Escrow: payments per day and status, and the disputes dated by the
-- payment they concern (`day` NULL for a dispute over a request only, which
-- every date range keeps, as the fake API does).
CREATE VIEW v_rep_escrow AS
SELECT (p.created_at AT TIME ZONE 'UTC')::date AS day,
       p.status,
       count(*)::int                            AS payments,
       sum(p.amount)                            AS total,
       min(p.amount)                            AS min_amount,
       max(p.amount)                            AS max_amount,
       0                                        AS disputes,
       0                                        AS open_disputes
FROM payments p
GROUP BY 1, 2
UNION ALL
SELECT (p.created_at AT TIME ZONE 'UTC')::date,
       NULL,
       0, NULL, NULL, NULL,
       count(*)::int,
       count(*) FILTER (WHERE d.status IN ('open', 'investigating'))::int
FROM disputes d
LEFT JOIN payments p ON p.payment_id = d.payment_id
GROUP BY 1;

-- 7. Points: issued and spent per day, account and source (D-075: badges,
-- challenges and rewards; no rule awards).
CREATE VIEW v_rep_points AS
SELECT (l.created_at AT TIME ZONE 'UTC')::date                    AS day,
       l.user_id,
       u.user_type,
       coalesce(c.company_name, u.first_name || ' ' || u.last_name) AS name,
       l.source_type,
       count(*)::int                                               AS entries,
       coalesce(sum(l.delta) FILTER (WHERE l.delta > 0), 0)::int   AS issued,
       coalesce(sum(l.delta) FILTER (WHERE l.delta < 0), 0)::int   AS spent,
       sum(l.delta)::int                                           AS net
FROM points_ledger l
JOIN users u ON u.user_id = l.user_id
LEFT JOIN companies c ON c.user_id = l.user_id
GROUP BY 1, 2, 3, 4, 5;

-- 8. Tiers: points awarded per day and account (lifetime counts awards only,
-- so spending never costs a tier, report §5 item 19), with the tier those
-- awards reach on their own. The API sums an account's days in range and
-- places the total on the `tiers` ladder.
CREATE VIEW v_rep_tiers AS
SELECT (l.created_at AT TIME ZONE 'UTC')::date AS day,
       l.user_id,
       sum(l.delta)::int                        AS awarded
FROM points_ledger l
WHERE l.delta > 0
GROUP BY 1, 2;

-- 9. Order lines (detailed): one row per order_items row.
CREATE VIEW v_rep_order_lines AS
SELECT o.order_id,
       o.order_date,
       (o.order_date AT TIME ZONE 'UTC')::date AS day,
       o.status,
       c.company_name                           AS company,
       p.name                                   AS part,
       i.qty,
       i.unit_price_at_order,
       i.qty * i.unit_price_at_order            AS line_total
FROM order_items i
JOIN orders o ON o.order_id = i.order_id
JOIN parts p ON p.part_id = i.part_id
JOIN companies c ON c.user_id = o.company_id;

-- 10. Service jobs (detailed): one row per request; `amount` is the accepted
-- bid's price, else NULL.
CREATE VIEW v_rep_service_jobs AS
SELECT r.service_request_id,
       r.created_at,
       (r.created_at AT TIME ZONE 'UTC')::date AS day,
       cu.first_name || ' ' || cu.last_name     AS customer,
       tu.first_name || ' ' || tu.last_name     AS technician,
       s.name                                   AS service,
       c.name                                   AS category,
       r.location_governorate                   AS governorate,
       r.status,
       b.proposed_price                         AS amount
FROM service_requests r
JOIN services s ON s.service_id = r.service_id
JOIN categories c ON c.category_id = s.category_id
JOIN users cu ON cu.user_id = r.customer_id
LEFT JOIN bids b ON b.request_id = r.service_request_id AND b.status = 'accepted'
LEFT JOIN users tu ON tu.user_id = b.technician_id;

-- 11. Points ledger (detailed): every entry with the account's running
-- balance in ledger order (no rule column: rule_id is always NULL, D-075).
CREATE VIEW v_rep_points_ledger AS
SELECT l.ledger_id,
       l.created_at,
       (l.created_at AT TIME ZONE 'UTC')::date AS day,
       coalesce(c.company_name, u.first_name || ' ' || u.last_name) AS "user",
       u.user_type,
       l.delta,
       l.reason,
       l.source_type,
       l.source_id,
       sum(l.delta) OVER (PARTITION BY l.user_id ORDER BY l.ledger_id)::int AS balance
FROM points_ledger l
JOIN users u ON u.user_id = l.user_id
LEFT JOIN companies c ON c.user_id = l.user_id;
