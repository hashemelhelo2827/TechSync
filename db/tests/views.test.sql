-- db/tests/views.test.sql
-- The eleven report views of migration 019 (PLAN.md §3.3, §10.3 "Views").
-- A small fixture with known numbers, spread over two days, then one
-- assertion block per view: each returns rows and its aggregates add up.
--
--   npm run db:test
--   psql -v ON_ERROR_STOP=1 -d techsync_test -f db/tests/views.test.sql

BEGIN;

DO $$
DECLARE
    n int;
BEGIN
    SELECT count(*) INTO n FROM information_schema.views
    WHERE table_schema = 'public' AND table_name LIKE 'v\_rep\_%';
    IF n <> 11 THEN
        RAISE EXCEPTION 'expected 11 report views (PLAN.md §3.3), found %', n;
    END IF;
END $$;

-- Fixture: a customer, a technician, a supplier, one finished job paid 700 on
-- day 1, one cancelled request on day 2, one order of 2 x 100 on day 2, two
-- ledger rows and a review.
CREATE TEMP TABLE fx (k text PRIMARY KEY, v bigint) ON COMMIT DROP;

DO $$
DECLARE
    hash constant text := '$2b$12$0123456789012345678901234567890123456789012345678901';
    cust bigint; tech bigint; comp bigint; svc bigint; cat bigint;
    req bigint; req2 bigint; part bigint; ord bigint;
BEGIN
    SELECT sp_register_user('customer', 'vw-cust@example.com', '+201000000901', hash, 'Vee', 'Cust',
        'Cairo', NULL, NULL, NULL, NULL, 'en', NULL, '{}', '{}', NULL,
        NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL) INTO cust;
    SELECT sp_register_user('technician', 'vw-tech@example.com', '+201000000902', hash, 'Vee', 'Tech',
        'Giza', NULL, NULL, NULL, NULL, NULL, 3, '{}', '{}', NULL,
        NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL) INTO tech;
    SELECT sp_register_user('company', 'vw-comp@example.com', '+201000000903', hash, 'Vee', 'Comp',
        NULL, NULL, NULL, NULL, NULL, NULL, NULL, '{}', '{}', NULL,
        'View Parts Co', 'supplier_only', 'REG-VW-1', 'TAX-VW-1', NULL, NULL, 'Vee', 'Owner') INTO comp;

    INSERT INTO categories (name, default_duration_minutes) VALUES ('View plumbing', 60) RETURNING category_id INTO cat;
    INSERT INTO services (category_id, name, base_price) VALUES (cat, 'View leak fix', 500) RETURNING service_id INTO svc;

    INSERT INTO service_requests (customer_id, service_id, status, request_type, location_governorate, created_at)
    VALUES (cust, svc, 'completed', 'posted', 'Cairo', '2030-01-01 08:00Z') RETURNING service_request_id INTO req;
    INSERT INTO request_events (request_id, status, actor_user_id, happened_at) VALUES
        (req, 'open', cust, '2030-01-01 08:00Z'),
        (req, 'completed', tech, '2030-01-01 14:00Z');
    INSERT INTO bids (request_id, technician_id, estimated_minutes, bid_type, proposed_price, status)
    VALUES (req, tech, 60, 'fixed', 700, 'accepted');
    INSERT INTO payments (service_request_id, payer_user_id, payee_technician_id, amount, method, status, created_at)
    VALUES (req, cust, tech, 700, 'card', 'released', '2030-01-01 09:00Z');
    INSERT INTO reviews (reviewer_id, rating, technician_id, service_request_id, review_date)
    VALUES (cust, 4, tech, req, '2030-01-01 15:00Z');

    INSERT INTO service_requests (customer_id, service_id, status, request_type, location_governorate, created_at)
    VALUES (cust, svc, 'cancelled', 'posted', 'Cairo', '2030-01-02 08:00Z') RETURNING service_request_id INTO req2;

    INSERT INTO parts (name) VALUES ('View gasket') RETURNING part_id INTO part;
    INSERT INTO company_parts (company_id, part_id, unit_price, stock_qty) VALUES (comp, part, 100, 10);
    SELECT sp_place_order(cust, comp, jsonb_build_array(jsonb_build_object('part_id', part, 'qty', 2)),
        'Cairo', NULL, NULL, '1 St', 'card', NULL) INTO ord;
    UPDATE orders SET order_date = '2030-01-02 10:00Z', status = 'delivered' WHERE order_id = ord;
    UPDATE payments SET created_at = '2030-01-02 10:00Z', status = 'released' WHERE order_id = ord;

    INSERT INTO points_ledger (user_id, delta, reason, source_type, source_id, created_at) VALUES
        (cust, 300, 'Badge earned: view', 'user_badges', 1, '2030-01-01 12:00Z'),
        (cust, -50, 'Reward: view', 'redemptions', 1, '2030-01-02 12:00Z');

    INSERT INTO fx VALUES ('cust', cust), ('tech', tech), ('comp', comp), ('req', req), ('req2', req2), ('ord', ord);
END $$;

DO $$
DECLARE r record;
BEGIN
    -- 1. revenue: two days, one service and one parts payment
    SELECT sum(payments) AS n, sum(total) AS s, min(min_amount) AS lo, max(max_amount) AS hi INTO r
    FROM v_rep_revenue WHERE day >= '2030-01-01';
    IF (r.n, r.s, r.lo, r.hi) IS DISTINCT FROM (2::bigint, 900::numeric, 200::numeric, 700::numeric) THEN
        RAISE EXCEPTION 'v_rep_revenue: got % payments, % total, min %, max %', r.n, r.s, r.lo, r.hi;
    END IF;
    IF (SELECT count(*) FROM v_rep_revenue WHERE day >= '2030-01-01') <> 2 THEN
        RAISE EXCEPTION 'v_rep_revenue: expected one row per day and kind';
    END IF;

    -- 2. jobs: 6 hours from open to completed
    SELECT sum(requests) AS n, sum(completed_jobs) AS c, max(max_hours) AS h INTO r
    FROM v_rep_jobs WHERE day >= '2030-01-01';
    IF (r.n, r.c, round(r.h, 1)) IS DISTINCT FROM (2::bigint, 1::bigint, 6.0) THEN
        RAISE EXCEPTION 'v_rep_jobs: got % requests, % completed, % hours', r.n, r.c, r.h;
    END IF;

    -- 3. ratings
    SELECT * INTO r FROM v_rep_ratings WHERE technician_id = (SELECT v FROM fx WHERE k = 'tech');
    IF (r.reviews, r.sum_rating, r.technician_name) IS DISTINCT FROM (1, 4, 'Vee Tech') THEN
        RAISE EXCEPTION 'v_rep_ratings: got %', row_to_json(r);
    END IF;

    -- 4. bids
    SELECT * INTO r FROM v_rep_bids WHERE service_request_id = (SELECT v FROM fx WHERE k = 'req');
    IF (r.bids, r.accepted, r.min_price, r.service) IS DISTINCT FROM (1, 1, 700::numeric, 'View leak fix') THEN
        RAISE EXCEPTION 'v_rep_bids: got %', row_to_json(r);
    END IF;

    -- 5. users: the three accounts, one governorate not given
    IF (SELECT sum(users) FROM v_rep_users WHERE governorate = 'Not given' AND user_type = 'company') < 1 THEN
        RAISE EXCEPTION 'v_rep_users: a company without a governorate should count as Not given';
    END IF;

    -- 6. escrow: both payments are released
    IF (SELECT sum(payments) FROM v_rep_escrow WHERE status = 'released' AND day >= '2030-01-01') <> 2 THEN
        RAISE EXCEPTION 'v_rep_escrow: expected 2 released payments';
    END IF;

    -- 7. points: issued 300, spent -50
    SELECT sum(issued) AS i, sum(spent) AS sp, sum(net) AS net INTO r FROM v_rep_points WHERE day >= '2030-01-01';
    IF (r.i, r.sp, r.net) IS DISTINCT FROM (300::bigint, -50::bigint, 250::bigint) THEN
        RAISE EXCEPTION 'v_rep_points: got issued %, spent %, net %', r.i, r.sp, r.net;
    END IF;

    -- 8. tiers: only awards count towards lifetime
    IF (SELECT sum(awarded) FROM v_rep_tiers WHERE day >= '2030-01-01') <> 300 THEN
        RAISE EXCEPTION 'v_rep_tiers: spending must not lower lifetime points';
    END IF;

    -- 9. order lines
    SELECT * INTO r FROM v_rep_order_lines WHERE order_id = (SELECT v FROM fx WHERE k = 'ord');
    IF (r.company, r.part, r.qty, r.line_total, r.day) IS DISTINCT FROM ('View Parts Co', 'View gasket', 2, 200::numeric, '2030-01-02'::date) THEN
        RAISE EXCEPTION 'v_rep_order_lines: got %', row_to_json(r);
    END IF;

    -- 10. service jobs: amount from the accepted bid, NULL without one
    SELECT * INTO r FROM v_rep_service_jobs WHERE service_request_id = (SELECT v FROM fx WHERE k = 'req');
    IF (r.customer, r.technician, r.category, r.amount) IS DISTINCT FROM ('Vee Cust', 'Vee Tech', 'View plumbing', 700::numeric) THEN
        RAISE EXCEPTION 'v_rep_service_jobs: got %', row_to_json(r);
    END IF;
    IF (SELECT amount FROM v_rep_service_jobs WHERE service_request_id = (SELECT v FROM fx WHERE k = 'req2')) IS NOT NULL THEN
        RAISE EXCEPTION 'v_rep_service_jobs: a request without an accepted bid has no amount';
    END IF;

    -- 11. points ledger: running balance 300 then 250
    IF ARRAY(SELECT balance FROM v_rep_points_ledger WHERE day >= '2030-01-01' ORDER BY ledger_id) <> ARRAY[300, 250] THEN
        RAISE EXCEPTION 'v_rep_points_ledger: the running balance is wrong';
    END IF;
END $$;

ROLLBACK;
