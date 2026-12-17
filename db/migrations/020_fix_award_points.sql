-- 020: correct sp_award_points's five-star streak (D-093).
--
-- In 017 the `five_star_streak` loop iterated `FOR cnt IN SELECT rating ...`
-- with `cnt` declared bigint, then read `cnt.rating`. PL/pgSQL raises
-- "missing FROM-clause entry for table cnt" as soon as the loop body runs,
-- i.e. for any technician who has a review and does not yet hold a
-- five_star_streak badge. Every caller then fails: GET /me/badges,
-- GET /challenges, and sp_complete_job for that technician's next job.
--
-- A migration that has run on main is never edited (PLAN.md §9 rule 5), so
-- the function is replaced here, unchanged except for a record variable
-- `rv` for that loop.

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
    rv            record;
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
                FOR rv IN
                    SELECT rating FROM reviews
                    WHERE technician_id = p_user_id
                    ORDER BY review_date DESC, review_id DESC
                LOOP
                    EXIT WHEN rv.rating <> 5;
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

