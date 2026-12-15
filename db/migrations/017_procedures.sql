-- 017_procedures.sql
-- The nine stored procedures of PLAN.md §3.2 (report §3.2-§3.8, §5).
--
-- This migration ships complete in one file: a migration is never edited once
-- it has run on `main` (PLAN.md §9 rule 5), so appending a procedure later
-- would mean editing history. The application calls these procs for every
-- multi-table write; the services keep the friendly, field-named errors and
-- the procs re-check the same rules as a backstop, raising `23514` (surfaced
-- as a 422) where a rule is broken.
--
-- Points (docs/api/BACKEND_HANDOFF.md §3.2, D-075): there are no per-action
-- rule awards. `sp_award_points` only refreshes challenges and grants badges;
-- every ledger row it writes has `rule_id` NULL.

-- ---------------------------------------------------------------------------
-- 1. sp_register_user (simple): users + subtype (+ skills/qualifications).
-- The caller resolves a technician's named company to `p_pending_company_id`
-- first (D-031), so "no such company" can be answered as a field error by the
-- service before any row exists.
CREATE OR REPLACE FUNCTION sp_register_user(
    p_user_type             text,
    p_email                 text,
    p_phone_number          text,
    p_hashed_password       text,
    p_first_name            text,
    p_last_name             text,
    p_address_governorate   text,
    p_address_district      text,
    p_address_city          text,
    p_address_street        text,
    p_bio                   text,
    p_preferred_language    text,
    p_years_of_experience   integer,
    p_skills                text[],
    p_qualifications        text[],
    p_pending_company_id    bigint,
    p_company_name          text,
    p_company_type          text,
    p_registration_number   text,
    p_tax_number            text,
    p_website               text,
    p_business_category     text,
    p_owner_first_name      text,
    p_owner_last_name       text
) RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
    new_user_id bigint;
BEGIN
    INSERT INTO users
        (user_type, email, phone_number, hashed_password, first_name, last_name,
         address_governorate, address_district, address_city, address_street, bio)
    VALUES
        (p_user_type, p_email, p_phone_number, p_hashed_password, p_first_name, p_last_name,
         p_address_governorate, p_address_district, p_address_city, p_address_street, p_bio)
    RETURNING user_id INTO new_user_id;

    IF p_user_type = 'customer' THEN
        INSERT INTO customers (user_id, preferred_language)
        VALUES (new_user_id, coalesce(p_preferred_language, 'en'));

    ELSIF p_user_type = 'company' THEN
        INSERT INTO companies
            (user_id, company_name, registration_number, tax_number, website,
             business_category, company_type, owner_first_name, owner_last_name)
        VALUES
            (new_user_id, p_company_name, p_registration_number, p_tax_number, p_website,
             p_business_category, p_company_type, p_owner_first_name, p_owner_last_name);

    ELSIF p_user_type = 'technician' THEN
        INSERT INTO technicians
            (user_id, years_of_experience, pending_company_id)
        VALUES
            (new_user_id, coalesce(p_years_of_experience, 0), p_pending_company_id);

        IF p_skills IS NOT NULL AND array_length(p_skills, 1) > 0 THEN
            INSERT INTO technician_skills (technician_id, skill)
            SELECT new_user_id, value FROM unnest(p_skills) AS value;
        END IF;

        IF p_qualifications IS NOT NULL AND array_length(p_qualifications, 1) > 0 THEN
            INSERT INTO technician_qualifications (technician_id, qualification)
            SELECT new_user_id, value FROM unnest(p_qualifications) AS value;
        END IF;
    END IF;

    RETURN new_user_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. sp_change_password (simple): only the new hash is stored (§5 item 23).
-- The caller has already compared the current password and refused a reuse.
CREATE OR REPLACE FUNCTION sp_change_password(
    p_user_id         bigint,
    p_new_hashed_password text
) RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE users
    SET hashed_password = p_new_hashed_password,
        updated_at = now()
    WHERE user_id = p_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'no account with id %', p_user_id
            USING ERRCODE = '23514';
    END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. sp_set_availability (simple): one technician slot. C07-C09 are enforced
-- by the table, so a bad range, a duplicate start or an overlap surfaces as
-- the constraint's own PostgreSQL error (23514 / 23505 / 23P01).
CREATE OR REPLACE FUNCTION sp_set_availability(
    p_technician_id bigint,
    p_start_time    timestamptz,
    p_end_time      timestamptz,
    p_is_blocked    boolean
) RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
    new_slot_id bigint;
BEGIN
    INSERT INTO technician_slots (technician_id, start_time, end_time, is_blocked)
    VALUES (p_technician_id, p_start_time, p_end_time, coalesce(p_is_blocked, false))
    RETURNING slot_id INTO new_slot_id;

    RETURN new_slot_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. sp_create_admin (simple): a staff account with `role = 'admin'`, plus the
-- audit row of who created it (report §3.9, §5 item 23: later admins are
-- created by an existing administrator).
CREATE OR REPLACE FUNCTION sp_create_admin(
    p_email            text,
    p_phone_number     text,
    p_hashed_password  text,
    p_first_name       text,
    p_last_name        text,
    p_department_shift text,
    p_actor_staff_id   bigint
) RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
    new_user_id bigint;
BEGIN
    INSERT INTO users
        (user_type, email, phone_number, hashed_password, first_name, last_name, is_verified)
    VALUES
        ('staff', p_email, p_phone_number, p_hashed_password, p_first_name, p_last_name, true)
    RETURNING user_id INTO new_user_id;

    INSERT INTO staff (user_id, role, department_shift)
    VALUES (new_user_id, 'admin', p_department_shift);

    INSERT INTO audit_logs (actor_user_id, action, entity_name, entity_id, after)
    VALUES (
        p_actor_staff_id,
        'create_admin',
        'users',
        new_user_id,
        jsonb_build_object(
            'user_type', 'staff',
            'role', 'admin',
            'email', p_email
        )
    );

    RETURN new_user_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. sp_award_points (complex engine): refresh the user's challenges, pay any
-- just finished, then grant every badge of the user's account type whose
-- metric has reached its threshold — repeating until nothing new is granted,
-- because a badge's points can lift lifetime points over a Royal threshold
-- (BACKEND_HANDOFF.md §3.2). `p_action`/`p_source_*` name the domain event
-- that prompted the call; no award is keyed to them (D-075), and each badge
-- or challenge pays at most once (C27 / `completed_at`).
--
-- Metric definitions are the ones the frontend's fake API has always used
-- (client/src/mocks/badges.js, challenges.js), so the server and the mocks
-- agree. Three badge metrics have no data behind them in the schema
-- (`on_time_percent`, `dispatch_24h_percent`, `partner_rating`); they are
-- skipped here — staff grant those badges by hand.
CREATE OR REPLACE FUNCTION sp_award_points(
    p_user_id     bigint,
    p_action      text,
    p_source_type text,
    p_source_id   bigint
) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
    u_type        text;
    u_verified    boolean;
    uc            record;
    ch            record;
    win_from      timestamptz;
    win_until     timestamptz;
    cnt           bigint;
    b             record;
    value         bigint;
    granted       boolean;
    inserted      integer;
BEGIN
    SELECT user_type, is_verified INTO u_type, u_verified
    FROM users WHERE user_id = p_user_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    -- Challenges first: a challenge reward can cross a badge threshold.
    FOR uc IN
        SELECT * FROM user_challenges
        WHERE user_id = p_user_id AND completed_at IS NULL
    LOOP
        SELECT * INTO ch FROM challenges WHERE challenge_id = uc.challenge_id;
        CONTINUE WHEN NOT FOUND;

        win_from  := greatest(uc.joined_at, ch.starts_at);
        win_until := least(now(), ch.ends_at);

        IF ch.metric = 'jobs_completed' THEN
            SELECT count(*) INTO cnt
            FROM request_events e
            JOIN service_requests r ON r.service_request_id = e.request_id
            WHERE e.status = 'completed'
              AND e.happened_at >= win_from AND e.happened_at <= win_until
              AND coalesce(
                    (SELECT technician_id FROM bids
                     WHERE request_id = r.service_request_id AND status = 'accepted'),
                    (SELECT ts.technician_id FROM technician_slots ts
                     WHERE ts.slot_id = r.slot_id)) = p_user_id;
        ELSIF ch.metric = 'reviews_written' THEN
            SELECT count(*) INTO cnt
            FROM reviews
            WHERE reviewer_id = p_user_id
              AND review_date >= win_from AND review_date <= win_until;
        ELSIF ch.metric = 'orders_delivered' THEN
            SELECT count(*) INTO cnt
            FROM orders
            WHERE placed_by_user_id = p_user_id AND status = 'delivered'
              AND order_date >= win_from AND order_date <= win_until;
        ELSIF ch.metric = 'orders_fulfilled' THEN
            SELECT count(*) INTO cnt
            FROM orders
            WHERE company_id = p_user_id AND status = 'delivered'
              AND order_date >= win_from AND order_date <= win_until;
        ELSE
            cnt := 0;
        END IF;

        IF cnt >= ch.target_value THEN
            UPDATE user_challenges
            SET progress = ch.target_value,
                completed_at = win_until
            WHERE user_id = p_user_id AND challenge_id = ch.challenge_id
              AND completed_at IS NULL;

            IF FOUND THEN
                INSERT INTO points_ledger
                    (user_id, delta, reason, rule_id, source_type, source_id)
                VALUES
                    (p_user_id, ch.reward_points,
                     'Challenge completed: ' || ch.title,
                     NULL, 'user_challenges', ch.challenge_id);
            END IF;
        ELSE
            UPDATE user_challenges
            SET progress = cnt::integer
            WHERE user_id = p_user_id AND challenge_id = ch.challenge_id
              AND completed_at IS NULL;
        END IF;
    END LOOP;

    -- Badges, to a fixed point.
    LOOP
        granted := false;

        FOR b IN
            SELECT * FROM badges
            WHERE category = u_type
              AND metric IS NOT NULL
              AND threshold IS NOT NULL
            ORDER BY badge_id
        LOOP
            CONTINUE WHEN EXISTS (
                SELECT 1 FROM user_badges
                WHERE user_id = p_user_id AND badge_id = b.badge_id
            );
            CONTINUE WHEN b.prerequisite_badge_id IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM user_badges
                WHERE user_id = p_user_id AND badge_id = b.prerequisite_badge_id
            );

            IF b.metric = 'first_completion' THEN
                SELECT (SELECT count(*) FROM service_requests
                        WHERE customer_id = p_user_id AND status = 'completed')
                     + (SELECT count(*) FROM orders
                        WHERE placed_by_user_id = p_user_id AND status = 'delivered')
                INTO value;
            ELSIF b.metric = 'jobs_completed' THEN
                IF u_type = 'customer' THEN
                    SELECT count(*) INTO value FROM service_requests
                    WHERE customer_id = p_user_id AND status = 'completed';
                ELSIF u_type = 'technician' THEN
                    SELECT count(*) INTO value FROM service_requests r
                    WHERE r.status = 'completed'
                      AND coalesce(
                            (SELECT technician_id FROM bids
                             WHERE request_id = r.service_request_id AND status = 'accepted'),
                            (SELECT ts.technician_id FROM technician_slots ts
                             WHERE ts.slot_id = r.slot_id)) = p_user_id;
                ELSE
                    value := 0;
                END IF;
            ELSIF b.metric = 'reviews_written' THEN
                SELECT count(*) INTO value FROM reviews WHERE reviewer_id = p_user_id;
            ELSIF b.metric = 'assets_serviced' THEN
                SELECT count(DISTINCT asset_id) INTO value FROM service_requests
                WHERE customer_id = p_user_id AND status = 'completed' AND asset_id IS NOT NULL;
            ELSIF b.metric = 'jobs_paid' THEN
                SELECT count(*) INTO value FROM payments
                WHERE payer_user_id = p_user_id
                  AND service_request_id IS NOT NULL AND status = 'released';
            ELSIF b.metric = 'lifetime_points' THEN
                SELECT coalesce(sum(delta) FILTER (WHERE delta > 0), 0) INTO value
                FROM points_ledger WHERE user_id = p_user_id;
            ELSIF b.metric = 'verified' THEN
                value := CASE WHEN u_verified THEN 1 ELSE 0 END;
            ELSIF b.metric = 'service_categories' THEN
                SELECT count(DISTINCT s.category_id) INTO value
                FROM service_requests r
                JOIN services s ON s.service_id = r.service_id
                WHERE r.status = 'completed'
                  AND coalesce(
                        (SELECT technician_id FROM bids
                         WHERE request_id = r.service_request_id AND status = 'accepted'),
                        (SELECT ts.technician_id FROM technician_slots ts
                         WHERE ts.slot_id = r.slot_id)) = p_user_id;
            ELSIF b.metric = 'five_star_streak' THEN
                value := 0;
                FOR cnt IN
                    SELECT rating FROM reviews
                    WHERE technician_id = p_user_id
                    ORDER BY review_date DESC, review_id DESC
                LOOP
                    EXIT WHEN cnt.rating <> 5;
                    value := value + 1;
                END LOOP;
            ELSIF b.metric = 'active_listings' THEN
                SELECT count(*) INTO value FROM company_parts
                WHERE company_id = p_user_id AND is_listed;
            ELSIF b.metric = 'orders_fulfilled' THEN
                SELECT count(*) INTO value FROM orders
                WHERE company_id = p_user_id AND status = 'delivered';
            ELSE
                -- on_time_percent, dispatch_24h_percent, partner_rating:
                -- no column measures these; staff grant such badges by hand.
                value := NULL;
            END IF;

            CONTINUE WHEN value IS NULL OR value < b.threshold;

            INSERT INTO user_badges (user_id, badge_id, points_awarded, source_type, source_id)
            VALUES (p_user_id, b.badge_id, b.points_value, NULL, NULL)
            ON CONFLICT (user_id, badge_id) DO NOTHING;
            GET DIAGNOSTICS inserted = ROW_COUNT;

            IF inserted > 0 THEN
                INSERT INTO points_ledger
                    (user_id, delta, reason, rule_id, source_type, source_id)
                VALUES
                    (p_user_id, b.points_value,
                     'Badge earned: ' || b.name,
                     NULL, 'user_badges', b.badge_id);
                granted := true;
            END IF;
        END LOOP;

        EXIT WHEN NOT granted;
    END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- 9. sp_respond_booking (complex): a technician takes or turns down a direct
-- booking on their own slot. Accepting records the offered price as the
-- request's accepted bid (`bid_type = 'fixed'`), so the escrow amount later
-- has its source for T2 (D-044); declining cancels and frees the slot.
CREATE OR REPLACE FUNCTION sp_respond_booking(
    p_service_request_id bigint,
    p_technician_id      bigint,
    p_accept             boolean,
    p_proposed_price     numeric,
    p_estimated_minutes  integer
) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
    req record;
BEGIN
    SELECT * INTO req FROM service_requests
    WHERE service_request_id = p_service_request_id
    FOR UPDATE;

    IF NOT FOUND
       OR req.request_type <> 'direct'
       OR req.status <> 'open'
       OR NOT EXISTS (
            SELECT 1 FROM technician_slots
            WHERE slot_id = req.slot_id AND technician_id = p_technician_id
       ) THEN
        RAISE EXCEPTION 'that booking cannot be answered by this technician'
            USING ERRCODE = '23514';
    END IF;

    IF p_accept THEN
        INSERT INTO bids
            (request_id, technician_id, estimated_minutes, status, bid_type, proposed_price)
        VALUES
            (p_service_request_id, p_technician_id, p_estimated_minutes,
             'accepted', 'fixed', p_proposed_price);

        UPDATE service_requests
        SET status = 'assigned'
        WHERE service_request_id = p_service_request_id;

        INSERT INTO request_events (request_id, status, actor_user_id)
        VALUES (p_service_request_id, 'assigned', p_technician_id);

        INSERT INTO notifications (user_id, kind, payload)
        VALUES (req.customer_id, 'booking_accepted',
                jsonb_build_object('service_request_id', p_service_request_id));
    ELSE
        UPDATE service_requests
        SET slot_id = NULL,
            status = 'cancelled'
        WHERE service_request_id = p_service_request_id;

        INSERT INTO request_events (request_id, status, actor_user_id)
        VALUES (p_service_request_id, 'cancelled', p_technician_id);

        INSERT INTO notifications (user_id, kind, payload)
        VALUES (req.customer_id, 'booking_declined',
                jsonb_build_object('service_request_id', p_service_request_id));
    END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. sp_accept_bid (complex): one winner, every other pending bid rejected,
-- the request assigned. No payment row is created here — `payments.method` is
-- NOT NULL and the customer has not chosen one yet (D-044); the payment is
-- created at checkout (`POST /requests/:id/pay`), with the full accepted
-- amount so T2 still holds when a reward discount is used (D-075).
CREATE OR REPLACE FUNCTION sp_accept_bid(
    p_bid_id      bigint,
    p_customer_id bigint
) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
    bid record;
    req record;
BEGIN
    SELECT * INTO bid FROM bids WHERE bid_id = p_bid_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'no bid with id %', p_bid_id USING ERRCODE = '23514';
    END IF;

    SELECT * INTO req FROM service_requests
    WHERE service_request_id = bid.request_id
    FOR UPDATE;

    IF req.customer_id <> p_customer_id
       OR req.status <> 'open'
       OR bid.status <> 'pending' THEN
        RAISE EXCEPTION 'that bid cannot be accepted'
            USING ERRCODE = '23514';
    END IF;

    UPDATE bids
    SET status = CASE WHEN bid_id = p_bid_id THEN 'accepted' ELSE 'rejected' END
    WHERE request_id = req.service_request_id AND status = 'pending';

    UPDATE service_requests
    SET status = 'assigned'
    WHERE service_request_id = req.service_request_id;

    INSERT INTO request_events (request_id, status, actor_user_id)
    VALUES (req.service_request_id, 'assigned', p_customer_id);

    INSERT INTO notifications (user_id, kind, payload)
    VALUES (bid.technician_id, 'bid_accepted',
            jsonb_build_object('service_request_id', req.service_request_id,
                               'bid_id', p_bid_id));
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. sp_place_order (complex): one order with one company (§5 item 27).
-- Every line must be in that company's listed inventory with enough stock;
-- stock is taken, each line snapshots the listed unit price, the total is
-- the sum of the lines (T1 keeps it), and a `held` payment to the company is
-- created for the full total. An optional redemption is fulfilled against
-- that payment with the full amount intact (D-075).
CREATE OR REPLACE FUNCTION sp_place_order(
    p_buyer_user_id       bigint,
    p_company_id          bigint,
    p_items               jsonb,
    p_location_governorate text,
    p_location_district   text,
    p_location_city       text,
    p_location_street     text,
    p_method              text,
    p_redemption_id       bigint
) RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
    comp_type  text;
    new_order  bigint;
    new_pay    bigint;
    line       record;
    listing    record;
    total      numeric(12, 2) := 0;
BEGIN
    SELECT company_type INTO comp_type FROM companies WHERE user_id = p_company_id;
    IF NOT FOUND OR comp_type NOT IN ('supplier_only', 'both') THEN
        RAISE EXCEPTION 'that company does not sell parts'
            USING ERRCODE = '23514';
    END IF;

    IF p_redemption_id IS NOT NULL AND NOT EXISTS (
        SELECT 1
        FROM redemptions r
        JOIN rewards w ON w.reward_id = r.reward_id
        WHERE r.redemption_id = p_redemption_id
          AND r.user_id = p_buyer_user_id
          AND r.status = 'pending'
          AND w.applies_to = 'orders'
    ) THEN
        RAISE EXCEPTION 'that reward cannot be used on this order'
            USING ERRCODE = '23514';
    END IF;

    INSERT INTO orders
        (company_id, placed_by_user_id,
         location_governorate, location_district, location_city, location_street)
    VALUES
        (p_company_id, p_buyer_user_id,
         p_location_governorate, p_location_district, p_location_city, p_location_street)
    RETURNING order_id INTO new_order;

    FOR line IN
        SELECT (item ->> 'part_id')::bigint  AS part_id,
               (item ->> 'qty')::integer     AS qty
        FROM jsonb_array_elements(p_items) AS item
    LOOP
        SELECT * INTO listing FROM company_parts
        WHERE company_id = p_company_id
          AND part_id = line.part_id
          AND is_listed
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'part % is not sold by that company', line.part_id
                USING ERRCODE = '23514';
        END IF;
        IF line.qty IS NULL OR line.qty <= 0 THEN
            RAISE EXCEPTION 'quantity for part % must be above zero', line.part_id
                USING ERRCODE = '23514';
        END IF;
        IF line.qty > listing.stock_qty THEN
            RAISE EXCEPTION 'not enough stock of part %', line.part_id
                USING ERRCODE = '23514';
        END IF;

        INSERT INTO order_items (order_id, part_id, company_id, qty, unit_price_at_order)
        VALUES (new_order, line.part_id, p_company_id, line.qty, listing.unit_price);

        UPDATE company_parts
        SET stock_qty = stock_qty - line.qty
        WHERE company_id = p_company_id AND part_id = line.part_id;

        total := total + line.qty * listing.unit_price;
    END LOOP;

    INSERT INTO payments
        (order_id, payer_user_id, payee_company_id, amount, method, status)
    VALUES
        (new_order, p_buyer_user_id, p_company_id, total, p_method, 'held')
    RETURNING payment_id INTO new_pay;

    IF p_redemption_id IS NOT NULL THEN
        UPDATE redemptions
        SET status = 'fulfilled', payment_id = new_pay
        WHERE redemption_id = p_redemption_id AND user_id = p_buyer_user_id
          AND status = 'pending';
    END IF;

    INSERT INTO notifications (user_id, kind, payload)
    VALUES (p_company_id, 'order_placed',
            jsonb_build_object('order_id', new_order));

    RETURN new_order;
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. sp_complete_job (complex): release the escrow, mark the invoice paid,
-- record the completion, use the paid company's oldest waiting payout bonus
-- (D-076), and refresh points for technician and customer.
CREATE OR REPLACE FUNCTION sp_complete_job(
    p_service_request_id bigint,
    p_actor_id           bigint
) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
    req       record;
    pay       record;
    inv       record;
    tech_id   bigint;
    comp_id   bigint;
    bonus_id  bigint;
BEGIN
    SELECT * INTO req FROM service_requests
    WHERE service_request_id = p_service_request_id
    FOR UPDATE;

    IF NOT FOUND OR req.status <> 'in_progress' THEN
        RAISE EXCEPTION 'that job cannot be completed now'
            USING ERRCODE = '23514';
    END IF;

    SELECT * INTO inv FROM invoices
    WHERE request_id = p_service_request_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the job has no invoice yet'
            USING ERRCODE = '23514';
    END IF;

    SELECT * INTO pay FROM payments
    WHERE service_request_id = p_service_request_id AND status = 'held'
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the job has no held payment to release'
            USING ERRCODE = '23514';
    END IF;

    SELECT coalesce(
               (SELECT technician_id FROM bids
                WHERE request_id = p_service_request_id AND status = 'accepted'),
               (SELECT ts.technician_id FROM technician_slots ts
                WHERE ts.slot_id = req.slot_id)) INTO tech_id;

    UPDATE payments SET status = 'released' WHERE payment_id = pay.payment_id;
    UPDATE invoices SET status = 'paid' WHERE invoice_id = inv.invoice_id;

    UPDATE service_requests
    SET status = 'completed'
    WHERE service_request_id = p_service_request_id;

    INSERT INTO request_events (request_id, status, actor_user_id)
    VALUES (p_service_request_id, 'completed', p_actor_id);

    -- Company payout bonus (D-076): the company this payment pays is the
    -- seller for an order; for a job it is the technician's employer.
    comp_id := coalesce(
        pay.payee_company_id,
        (SELECT company_id FROM technicians WHERE user_id = tech_id)
    );

    IF comp_id IS NOT NULL THEN
        SELECT r.redemption_id INTO bonus_id
        FROM redemptions r
        JOIN rewards w ON w.reward_id = r.reward_id
        WHERE r.user_id = comp_id
          AND r.status = 'pending'
          AND w.applies_to = 'payouts'
        ORDER BY r.redeemed_at, r.redemption_id
        LIMIT 1
        FOR UPDATE OF r;

        IF FOUND THEN
            UPDATE redemptions
            SET status = 'fulfilled', payment_id = pay.payment_id
            WHERE redemption_id = bonus_id;
        END IF;
    END IF;

    INSERT INTO notifications (user_id, kind, payload)
    VALUES (req.customer_id, 'job_completed',
            jsonb_build_object('service_request_id', p_service_request_id));

    IF tech_id IS NOT NULL THEN
        INSERT INTO notifications (user_id, kind, payload)
        VALUES (tech_id, 'payment_released',
                jsonb_build_object('service_request_id', p_service_request_id));

        PERFORM sp_award_points(tech_id, 'job_completed', NULL, NULL);
    END IF;

    PERFORM sp_award_points(req.customer_id, 'job_completed', NULL, NULL);
END;
$$;
