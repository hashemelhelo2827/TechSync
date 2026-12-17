-- db/tests/procedures.test.sql
-- Behavioural proofs for the nine procedures (017) and T1-T7 (018).
-- Source of truth: PLAN.md §3.2, report §7.2, docs/api/BACKEND_HANDOFF.md §3.2.
--
-- Ownership note (PLAN.md §10.3): this file passes to Youssef; it landed with
-- migrations 017-018 so 017 ships proven, not just present.
--
-- Every assertion raises, so the file fails loudly under both runners:
--   npm run db:test
--   psql -v ON_ERROR_STOP=1 -d techsync_test -f db/tests/procedures.test.sql

BEGIN;

-- sp_register_user + sp_change_password + sp_create_admin (simple procs).
DO $$
DECLARE cust bigint;
DECLARE tech bigint;
DECLARE comp bigint;
DECLARE actor bigint;
DECLARE new_admin bigint;
BEGIN
    -- A company first, so a technician can name it as pending (D-031).
    SELECT sp_register_user(
        'company', 'pc-comp@example.com', '+201000000701',
        '$2b$12$0123456789012345678901234567890123456789012345678901',
        'Pc', 'Comp', NULL, NULL, NULL, NULL, NULL,
        NULL, NULL, '{}', '{}', NULL,
        'Proc Fixture Co', 'both', 'REG-PC-1', 'TAX-PC-1', NULL, NULL, 'Pc', 'Owner'
    ) INTO comp;

    SELECT sp_register_user(
        'customer', 'pc-cust@example.com', '+201000000702',
        '$2b$12$0123456789012345678901234567890123456789012345678901',
        'Pc', 'Cust', 'Cairo', NULL, 'Nasr City', NULL, NULL,
        'en', NULL, '{}', '{}', NULL,
        NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
    ) INTO cust;
    IF NOT EXISTS (SELECT 1 FROM customers WHERE user_id = cust) THEN
        RAISE EXCEPTION 'sp_register_user did not create the customer subtype row';
    END IF;

    SELECT sp_register_user(
        'technician', 'pc-tech@example.com', '+201000000703',
        '$2b$12$0123456789012345678901234567890123456789012345678902',
        'Pc', 'Tech', NULL, NULL, NULL, NULL, NULL,
        NULL, 6, ARRAY['Electrical', 'Plumbing'], ARRAY['Grade A'], comp,
        NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
    ) INTO tech;
    IF NOT EXISTS (SELECT 1 FROM technician_skills WHERE technician_id = tech AND skill = 'Electrical') THEN
        RAISE EXCEPTION 'sp_register_user did not store the technician skills';
    END IF;
    IF (SELECT pending_company_id FROM technicians WHERE user_id = tech) <> comp THEN
        RAISE EXCEPTION 'sp_register_user did not record the pending company';
    END IF;

    BEGIN
        PERFORM sp_register_user(
            'customer', 'pc-cust@example.com', '+201000000799',
            '$2b$12$0123456789012345678901234567890123456789012345678901',
            'Pc', 'Dup', NULL, NULL, NULL, NULL, NULL,
            'en', NULL, '{}', '{}', NULL,
            NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
        RAISE EXCEPTION 'sp_register_user accepted a duplicate email';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    PERFORM sp_change_password(cust,
        '$2b$12$9999999999999999999999999999999999999999999999999999');
    IF (SELECT hashed_password FROM users WHERE user_id = cust) <> '$2b$12$9999999999999999999999999999999999999999999999999999' THEN
        RAISE EXCEPTION 'sp_change_password did not store the new hash';
    END IF;

    BEGIN
        PERFORM sp_change_password(42424242, '$2b$12$9999999999999999999999999999999999999999999999999999');
        RAISE EXCEPTION 'sp_change_password accepted a missing account';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    -- The first staff actor exists so the audit row has someone to name.
    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('staff', 'pc-actor@example.com', '+201000000704',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Pc', 'Actor')
    RETURNING user_id INTO actor;
    INSERT INTO staff (user_id, role) VALUES (actor, 'admin');

    SELECT sp_create_admin(
        'pc-admin@example.com', '+201000000705',
        '$2b$12$0123456789012345678901234567890123456789012345678901',
        'Pc', 'Admin', 'Day shift', actor
    ) INTO new_admin;

    IF NOT EXISTS (SELECT 1 FROM staff WHERE user_id = new_admin AND role = 'admin') THEN
        RAISE EXCEPTION 'sp_create_admin did not create the admin staff row';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM audit_logs
                   WHERE actor_user_id = actor AND action = 'create_admin' AND entity_id = new_admin) THEN
        RAISE EXCEPTION 'sp_create_admin did not write its audit row';
    END IF;
END $$;

-- sp_set_availability (C07-C09 through the proc).
DO $$
DECLARE tech bigint;
DECLARE slot bigint;
BEGIN
    SELECT user_id INTO tech FROM users WHERE email = 'pc-tech@example.com';

    SELECT sp_set_availability(tech, '2027-02-01 09:00+00', '2027-02-01 10:00+00', false)
    INTO slot;
    IF slot IS NULL THEN
        RAISE EXCEPTION 'sp_set_availability returned no slot id';
    END IF;

    BEGIN
        PERFORM sp_set_availability(tech, '2027-02-01 09:30+00', '2027-02-01 10:30+00', false);
        RAISE EXCEPTION 'sp_set_availability accepted an overlapping slot (C09)';
    EXCEPTION
        WHEN exclusion_violation THEN NULL;
    END;

    BEGIN
        PERFORM sp_set_availability(tech, '2027-02-02 10:00+00', '2027-02-02 09:00+00', false);
        RAISE EXCEPTION 'sp_set_availability accepted end before start (C07)';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;
END $$;

-- Shared catalog fixtures for the money-path procedures.
DO $$
BEGIN
    INSERT INTO categories (name, default_duration_minutes) VALUES ('Proc category', 60);
    INSERT INTO services (category_id, name, base_price)
    SELECT category_id, 'Proc fixture service', 500 FROM categories WHERE name = 'Proc category';
    INSERT INTO parts (name) VALUES ('Proc fixture part');
    INSERT INTO company_parts (company_id, part_id, unit_price, stock_qty)
    SELECT c.user_id, p.part_id, 100, 5
    FROM companies c, parts p
    WHERE c.company_name = 'Proc Fixture Co' AND p.name = 'Proc fixture part';
END $$;

-- sp_award_points: badges to a fixed point (a badge's points cross the next
-- badge's lifetime threshold in the same call), then idempotency.
DO $$
DECLARE cust bigint;
DECLARE svc bigint;
BEGIN
    SELECT user_id INTO cust FROM users WHERE email = 'pc-cust@example.com';
    SELECT service_id INTO svc FROM services WHERE name = 'Proc fixture service';

    INSERT INTO badges (name, icon_url, criteria, category, metric, threshold, points_value)
    VALUES ('Proc First Job', '/badges/proc-first.svg', 'Complete one job (proc test)',
            'customer', 'jobs_completed', 1, 50),
           ('Proc Lifetime', '/badges/proc-lifetime.svg', 'Reach 50 lifetime points (proc test)',
            'customer', 'lifetime_points', 50, 500);

    INSERT INTO service_requests (customer_id, service_id, request_type, status)
    VALUES (cust, svc, 'posted', 'completed');

    PERFORM sp_award_points(cust, 'job_completed', NULL, NULL);

    IF (SELECT count(*) FROM user_badges WHERE user_id = cust) <> 2 THEN
        RAISE EXCEPTION 'sp_award_points did not grant both badges in one call';
    END IF;
    IF (SELECT coalesce(sum(delta), 0) FROM points_ledger WHERE user_id = cust) <> 550 THEN
        RAISE EXCEPTION 'sp_award_points badge ledger rows do not sum to 550';
    END IF;
    IF EXISTS (SELECT 1 FROM points_ledger WHERE user_id = cust AND rule_id IS NOT NULL) THEN
        RAISE EXCEPTION 'sp_award_points wrote a ledger row with a rule id (D-075)';
    END IF;

    PERFORM sp_award_points(cust, 'job_completed', NULL, NULL);
    IF (SELECT count(*) FROM points_ledger WHERE user_id = cust) <> 2 THEN
        RAISE EXCEPTION 'sp_award_points paid a second time (not idempotent)';
    END IF;
END $$;

-- sp_award_points: a challenge pays once, challenges before badges.
DO $$
DECLARE cust bigint;
DECLARE tech bigint;
DECLARE ch bigint;
BEGIN
    SELECT user_id INTO cust FROM users WHERE email = 'pc-cust@example.com';
    SELECT user_id INTO tech FROM users WHERE email = 'pc-tech@example.com';

    INSERT INTO challenges (title, metric, target_value, reward_points, starts_at, ends_at)
    VALUES ('Proc review rally', 'reviews_written', 2, 60,
            now() - interval '2 days', now() + interval '1 day')
    RETURNING challenge_id INTO ch;

    INSERT INTO user_challenges (user_id, challenge_id) VALUES (cust, ch);

    INSERT INTO reviews (reviewer_id, rating, technician_id)
    VALUES (cust, 5, tech), (cust, 4, tech);

    PERFORM sp_award_points(cust, 'review_written', NULL, NULL);

    IF NOT EXISTS (SELECT 1 FROM user_challenges
                   WHERE user_id = cust AND challenge_id = ch AND completed_at IS NOT NULL) THEN
        RAISE EXCEPTION 'sp_award_points did not complete the finished challenge';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM points_ledger
                   WHERE user_id = cust AND source_type = 'user_challenges' AND delta = 60) THEN
        RAISE EXCEPTION 'sp_award_points did not pay the challenge reward';
    END IF;

    PERFORM sp_award_points(cust, 'review_written', NULL, NULL);
    IF (SELECT count(*) FROM points_ledger
        WHERE user_id = cust AND source_type = 'user_challenges') <> 1 THEN
        RAISE EXCEPTION 'sp_award_points paid the challenge twice';
    END IF;
END $$;

-- sp_respond_booking: decline frees the slot; accept records the price as the
-- accepted bid; another technician cannot answer.
DO $$
DECLARE cust bigint;
DECLARE tech bigint;
DECLARE tech2 bigint;
DECLARE svc bigint;
DECLARE slot bigint;
DECLARE req bigint;
BEGIN
    SELECT user_id INTO cust FROM users WHERE email = 'pc-cust@example.com';
    SELECT user_id INTO tech FROM users WHERE email = 'pc-tech@example.com';
    SELECT service_id INTO svc FROM services WHERE name = 'Proc fixture service';

    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('technician', 'pc-tech2@example.com', '+201000000706',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Pc', 'TechTwo')
    RETURNING user_id INTO tech2;
    INSERT INTO technicians (user_id) VALUES (tech2);

    INSERT INTO technician_slots (technician_id, start_time, end_time)
    VALUES (tech, '2027-03-01 09:00+00', '2027-03-01 10:00+00')
    RETURNING slot_id INTO slot;
    INSERT INTO service_requests (customer_id, service_id, slot_id, request_type)
    VALUES (cust, svc, slot, 'direct') RETURNING service_request_id INTO req;

    BEGIN
        PERFORM sp_respond_booking(req, tech2, true, 900, 60);
        RAISE EXCEPTION 'sp_respond_booking let another technician answer a booking';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    PERFORM sp_respond_booking(req, tech, false, NULL, NULL);
    IF (SELECT status FROM service_requests WHERE service_request_id = req) <> 'cancelled'
       OR (SELECT slot_id FROM service_requests WHERE service_request_id = req) IS NOT NULL THEN
        RAISE EXCEPTION 'decline did not cancel the request and free the slot';
    END IF;

    INSERT INTO technician_slots (technician_id, start_time, end_time)
    VALUES (tech, '2027-03-02 09:00+00', '2027-03-02 10:00+00')
    RETURNING slot_id INTO slot;
    INSERT INTO service_requests (customer_id, service_id, slot_id, request_type)
    VALUES (cust, svc, slot, 'direct') RETURNING service_request_id INTO req;

    PERFORM sp_respond_booking(req, tech, true, 800, 90);
    IF (SELECT status FROM service_requests WHERE service_request_id = req) <> 'assigned' THEN
        RAISE EXCEPTION 'accepting a direct booking did not assign the request';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM bids
                   WHERE request_id = req AND technician_id = tech
                     AND status = 'accepted' AND bid_type = 'fixed' AND proposed_price = 800) THEN
        RAISE EXCEPTION 'accepting a direct booking did not record the accepted fixed bid';
    END IF;
END $$;

-- sp_accept_bid + T2: one winner; the escrow amount must equal that bid.
DO $$
DECLARE cust bigint;
DECLARE tech bigint;
DECLARE tech2 bigint;
DECLARE svc bigint;
DECLARE req bigint;
DECLARE bid_win bigint;
DECLARE bid_lose bigint;
BEGIN
    SELECT user_id INTO cust FROM users WHERE email = 'pc-cust@example.com';
    SELECT user_id INTO tech FROM users WHERE email = 'pc-tech@example.com';
    SELECT user_id INTO tech2 FROM users WHERE email = 'pc-tech2@example.com';
    SELECT service_id INTO svc FROM services WHERE name = 'Proc fixture service';

    INSERT INTO service_requests (customer_id, service_id, request_type)
    VALUES (cust, svc, 'posted') RETURNING service_request_id INTO req;

    INSERT INTO bids (request_id, technician_id, estimated_minutes, bid_type, proposed_price)
    VALUES (req, tech, 60, 'fixed', 700) RETURNING bid_id INTO bid_win;
    INSERT INTO bids (request_id, technician_id, estimated_minutes, bid_type, proposed_price)
    VALUES (req, tech2, 60, 'fixed', 650) RETURNING bid_id INTO bid_lose;

    PERFORM sp_accept_bid(bid_win, cust);

    IF (SELECT status FROM bids WHERE bid_id = bid_lose) <> 'rejected'
       OR (SELECT status FROM service_requests WHERE service_request_id = req) <> 'assigned' THEN
        RAISE EXCEPTION 'sp_accept_bid did not reject the loser and assign the request';
    END IF;

    -- T2: paying anything but the accepted bid is refused by the trigger.
    BEGIN
        INSERT INTO payments (service_request_id, payer_user_id, payee_technician_id,
                              amount, method, status)
        VALUES (req, cust, tech, 999, 'card', 'held');
        RAISE EXCEPTION 'T2 accepted a payment that is not the accepted bid';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO payments (service_request_id, payer_user_id, payee_technician_id,
                          amount, method, status)
    VALUES (req, cust, tech, 700, 'card', 'held');

    UPDATE service_requests SET status = 'in_progress' WHERE service_request_id = req;
    INSERT INTO invoices (request_id, technician_id, amount) VALUES (req, tech, 700);

    PERFORM sp_complete_job(req, tech);

    IF (SELECT status FROM service_requests WHERE service_request_id = req) <> 'completed'
       OR (SELECT status FROM payments WHERE service_request_id = req) <> 'released'
       OR (SELECT status FROM invoices WHERE request_id = req) <> 'paid' THEN
        RAISE EXCEPTION 'sp_complete_job did not complete, release and mark paid';
    END IF;

    BEGIN
        PERFORM sp_complete_job(req, tech);
        RAISE EXCEPTION 'sp_complete_job completed an already completed job';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;
END $$;

-- sp_place_order + T1/T2/T3: stock taken, total maintained, held payment,
-- reward fulfilled with the full amount; guards refuse bad lines.
DO $$
DECLARE cust bigint;
DECLARE comp bigint;
DECLARE part bigint;
DECLARE ord bigint;
DECLARE reward bigint;
DECLARE redemption bigint;
DECLARE pay bigint;
BEGIN
    SELECT user_id INTO cust FROM users WHERE email = 'pc-cust@example.com';
    SELECT user_id INTO comp FROM companies WHERE company_name = 'Proc Fixture Co';
    SELECT part_id INTO part FROM parts WHERE name = 'Proc fixture part';

    INSERT INTO rewards (name, point_cost, discount_egp, applies_to, stock)
    VALUES ('Proc parts reward', 10, 50, 'orders', 5) RETURNING reward_id INTO reward;
    INSERT INTO redemptions (user_id, reward_id) VALUES (cust, reward)
    RETURNING redemption_id INTO redemption;

    SELECT sp_place_order(
        cust, comp,
        jsonb_build_array(jsonb_build_object('part_id', part, 'qty', 2)),
        'Cairo', NULL, 'Nasr City', '1 Proc St', 'card', redemption
    ) INTO ord;

    IF (SELECT total_price FROM orders WHERE order_id = ord) <> 200 THEN
        RAISE EXCEPTION 'T1 did not maintain orders.total_price from the lines';
    END IF;
    IF (SELECT stock_qty FROM company_parts WHERE company_id = comp AND part_id = part) <> 3 THEN
        RAISE EXCEPTION 'sp_place_order did not take the stock';
    END IF;

    SELECT payment_id INTO pay FROM payments WHERE order_id = ord;
    IF (SELECT status FROM payments WHERE payment_id = pay) <> 'held'
       OR (SELECT amount FROM payments WHERE payment_id = pay) <> 200 THEN
        RAISE EXCEPTION 'sp_place_order did not create the held full-amount payment';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM redemptions
                   WHERE redemption_id = redemption AND status = 'fulfilled' AND payment_id = pay) THEN
        RAISE EXCEPTION 'sp_place_order did not fulfil the redemption on the payment';
    END IF;

    BEGIN
        PERFORM sp_place_order(
            cust, comp,
            jsonb_build_array(jsonb_build_object('part_id', part, 'qty', 99)),
            'Cairo', NULL, NULL, '1 Proc St', 'card', NULL);
        RAISE EXCEPTION 'sp_place_order accepted more than the stock';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    -- T1 on UPDATE: editing a line re-totals its order.
    UPDATE order_items SET qty = 3 WHERE order_id = ord;
    IF (SELECT total_price FROM orders WHERE order_id = ord) <> 300 THEN
        RAISE EXCEPTION 'T1 did not re-total the order after a line update';
    END IF;

    -- T3: a company account cannot be the buyer of an order.
    BEGIN
        INSERT INTO orders (company_id, placed_by_user_id) VALUES (comp, comp);
        RAISE EXCEPTION 'T3 let a company place an order';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;
END $$;

-- T4, T5/T6, T7 existence: self-review refused; message numbers assigned per
-- session by the trigger; every trigger of §7.2 present.
DO $$
DECLARE cust bigint;
DECLARE tech bigint;
DECLARE sess bigint;
DECLARE want text;
BEGIN
    SELECT user_id INTO cust FROM users WHERE email = 'pc-cust@example.com';
    SELECT user_id INTO tech FROM users WHERE email = 'pc-tech@example.com';

    BEGIN
        INSERT INTO reviews (reviewer_id, rating, technician_id) VALUES (tech, 5, tech);
        RAISE EXCEPTION 'T4 let a technician review themselves';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO chat_sessions (initiator_id, receiver_id) VALUES (cust, tech)
    RETURNING session_id INTO sess;

    INSERT INTO messages (session_id, message_id, sender_role, content)
    VALUES (sess, 0, 'i', 'First by trigger');
    INSERT INTO messages (session_id, message_id, sender_role, content)
    VALUES (sess, 0, 'r', 'Second by trigger');

    IF (SELECT string_agg(message_id::text, ',' ORDER BY message_id) FROM messages
        WHERE session_id = sess) <> '1,2' THEN
        RAISE EXCEPTION 'T6 did not assign the per-session message numbers 1, 2';
    END IF;

    FOREACH want IN ARRAY ARRAY[
        'trg_order_total', 'trg_payment_amount', 'trg_order_buyer',
        'trg_review_author', 'trg_message_sender', 'trg_message_number',
        'trg_ledger_append_only'
    ]
    LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = want AND NOT tgisinternal) THEN
            RAISE EXCEPTION 'trigger % is missing (report §7.2)', want;
        END IF;
    END LOOP;

    -- All nine procedures of PLAN.md §3.2 exist.
    FOREACH want IN ARRAY ARRAY[
        'sp_register_user', 'sp_change_password', 'sp_set_availability',
        'sp_create_admin', 'sp_accept_bid', 'sp_place_order',
        'sp_complete_job', 'sp_award_points', 'sp_respond_booking'
    ]
    LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = want) THEN
            RAISE EXCEPTION 'procedure % is missing (PLAN.md §3.2)', want;
        END IF;
    END LOOP;
END $$;

-- sp_award_points with reviews on file (020, D-093): the five-star streak is
-- counted, the badge granted once, and a broken streak grants nothing.
DO $$
DECLARE
    hash constant text := '$2b$12$0123456789012345678901234567890123456789012345678901';
    tech bigint; tech2 bigint; cust bigint; streak bigint;
BEGIN
    SELECT sp_register_user('technician', 'st-tech@example.com', '+201000000951', hash, 'St', 'Tech',
        NULL, NULL, NULL, NULL, NULL, NULL, 2, '{}', '{}', NULL,
        NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL) INTO tech;
    SELECT sp_register_user('technician', 'st-tech2@example.com', '+201000000952', hash, 'St', 'Tech2',
        NULL, NULL, NULL, NULL, NULL, NULL, 2, '{}', '{}', NULL,
        NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL) INTO tech2;
    SELECT sp_register_user('customer', 'st-cust@example.com', '+201000000953', hash, 'St', 'Cust',
        NULL, NULL, NULL, NULL, NULL, 'en', NULL, '{}', '{}', NULL,
        NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL) INTO cust;
    INSERT INTO badges (name, icon_url, criteria, category, metric, threshold, points_value, tier_label)
    VALUES ('Streak test', '/badges/streak-test.svg', 'Two five-star reviews in a row.', 'technician', 'five_star_streak', 2, 40, 'Gold')
    RETURNING badge_id INTO streak;

    INSERT INTO reviews (reviewer_id, rating, technician_id, review_date) VALUES
        (cust, 5, tech, now() - interval '2 days'),
        (cust, 5, tech, now() - interval '1 day'),
        (cust, 5, tech2, now() - interval '2 days'),
        (cust, 3, tech2, now() - interval '1 day');

    PERFORM sp_award_points(tech, 'review_received', NULL, NULL);
    PERFORM sp_award_points(tech, 'review_received', NULL, NULL);
    PERFORM sp_award_points(tech2, 'review_received', NULL, NULL);

    IF (SELECT count(*) FROM user_badges WHERE user_id = tech AND badge_id = streak) <> 1 THEN
        RAISE EXCEPTION 'sp_award_points did not grant the five-star streak badge exactly once';
    END IF;
    IF (SELECT count(*) FROM points_ledger WHERE user_id = tech AND source_type = 'user_badges' AND source_id = streak) <> 1 THEN
        RAISE EXCEPTION 'the streak badge should write one ledger row';
    END IF;
    IF EXISTS (SELECT 1 FROM user_badges WHERE user_id = tech2 AND badge_id = streak) THEN
        RAISE EXCEPTION 'a streak broken by the newest review must not earn the badge';
    END IF;
END $$;

ROLLBACK;
