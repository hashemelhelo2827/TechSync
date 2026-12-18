-- 021: notifications for awards and tier changes (D-106, closes Q-014).
--
-- Report §2 says every user sees notifications "generated for them by bids,
-- awards, releases, and tier changes". The procedures of 017 already write the
-- bid, booking, release and order kinds; nothing wrote the award or tier ones.
-- sp_award_points is where every badge, challenge reward and therefore every
-- tier change happens (the ledger holds badge, challenge and reward rows only,
-- D-075, and a reward spends points without lowering lifetime points), so it
-- now writes them too:
--   badge_earned         {badge_id, name}         one per badge granted
--   challenge_completed  {challenge_id, title}    one per challenge paid
--   tier_changed         {tier_name}              when lifetime points cross a
--                                                 tiers.min_lifetime_points
-- The function is otherwise 020's, unchanged (a migration that has run on main
-- is never edited, PLAN.md §9 rule 5).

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
    tier_before   text;
    tier_after    text;
BEGIN
    SELECT user_type, is_verified INTO u_type, u_verified
    FROM users WHERE user_id = p_user_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    SELECT tier_name INTO tier_before FROM tiers
    WHERE min_lifetime_points <= (SELECT coalesce(sum(delta) FILTER (WHERE delta > 0), 0)
                                  FROM points_ledger WHERE user_id = p_user_id)
    ORDER BY min_lifetime_points DESC LIMIT 1;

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

                INSERT INTO notifications (user_id, kind, payload)
                VALUES (p_user_id, 'challenge_completed',
                        jsonb_build_object('challenge_id', ch.challenge_id, 'title', ch.title));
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

                INSERT INTO notifications (user_id, kind, payload)
                VALUES (p_user_id, 'badge_earned',
                        jsonb_build_object('badge_id', b.badge_id, 'name', b.name));
                granted := true;
            END IF;
        END LOOP;

        EXIT WHEN NOT granted;
    END LOOP;

    SELECT tier_name INTO tier_after FROM tiers
    WHERE min_lifetime_points <= (SELECT coalesce(sum(delta) FILTER (WHERE delta > 0), 0)
                                  FROM points_ledger WHERE user_id = p_user_id)
    ORDER BY min_lifetime_points DESC LIMIT 1;

    IF tier_after IS DISTINCT FROM tier_before THEN
        INSERT INTO notifications (user_id, kind, payload)
        VALUES (p_user_id, 'tier_changed', jsonb_build_object('tier_name', tier_after));
    END IF;
END;
$$;

