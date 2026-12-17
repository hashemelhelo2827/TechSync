-- db/tests/schema.test.sql
-- Column and constraint parity for all 40 relations (rows 1-40, migrations
-- 001-016; procedures and triggers are proven in procedures.test.sql).
-- Source of truth: report §3.12 and §7.1 (C01-C32).
--
-- Ownership note (PLAN.md §10.3): this file passes to Youssef; rows 18-40 and
-- the C10-C32 blocks landed with migrations 010-016 (D-085).
--
-- Every assertion raises, so the file fails loudly under both runners:
--   npm run db:test
--   psql -v ON_ERROR_STOP=1 -d techsync_test -f db/tests/schema.test.sql

BEGIN;

CREATE TEMP TABLE expected_column (
    table_name  text,
    column_name text,
    data_type   text
) ON COMMIT DROP;

INSERT INTO expected_column (table_name, column_name, data_type) VALUES
    -- §3.12 row 1: users
    ('users', 'user_id',             'bigint'),
    ('users', 'user_type',           'text'),
    ('users', 'email',               'text'),
    ('users', 'phone_number',        'text'),
    ('users', 'hashed_password',     'text'),
    ('users', 'first_name',          'text'),
    ('users', 'last_name',           'text'),
    ('users', 'address_governorate', 'text'),
    ('users', 'address_district',    'text'),
    ('users', 'address_city',        'text'),
    ('users', 'address_street',      'text'),
    ('users', 'bio',                 'text'),
    ('users', 'is_verified',         'boolean'),
    ('users', 'is_active',           'boolean'),
    ('users', 'created_at',          'timestamp with time zone'),
    ('users', 'updated_at',          'timestamp with time zone'),
    -- §3.12 row 2: staff
    ('staff', 'user_id',          'bigint'),
    ('staff', 'role',             'text'),
    ('staff', 'privilege',        'text'),
    ('staff', 'department_shift', 'text'),
    -- §3.12 row 3: customers
    ('customers', 'user_id',            'bigint'),
    ('customers', 'preferred_language', 'text'),
    -- §3.12 row 5: companies (company_name is D-030)
    ('companies', 'user_id',             'bigint'),
    ('companies', 'company_name',        'text'),
    ('companies', 'registration_number', 'text'),
    ('companies', 'tax_number',          'text'),
    ('companies', 'website',             'text'),
    ('companies', 'business_category',   'text'),
    ('companies', 'company_type',        'text'),
    ('companies', 'owner_first_name',    'text'),
    ('companies', 'owner_last_name',     'text'),
    -- §3.12 row 4: technicians (pending_company_id is D-031)
    ('technicians', 'user_id',             'bigint'),
    ('technicians', 'years_of_experience', 'integer'),
    ('technicians', 'is_active',           'boolean'),
    ('technicians', 'company_id',          'bigint'),
    ('technicians', 'pending_company_id',  'bigint'),
    ('technicians', 'rating_cache',        'numeric'),
    -- §3.12 row 6: technician_skills
    ('technician_skills', 'technician_id', 'bigint'),
    ('technician_skills', 'skill',         'text'),
    -- §3.12 row 7: technician_qualifications
    ('technician_qualifications', 'technician_id', 'bigint'),
    ('technician_qualifications', 'qualification', 'text'),
    -- §3.12 row 8: family_links
    ('family_links', 'customer_a_id', 'bigint'),
    ('family_links', 'customer_b_id', 'bigint'),
    -- §3.12 row 9: staff_manages_user
    ('staff_manages_user', 'staff_id',   'bigint'),
    ('staff_manages_user', 'user_id',    'bigint'),
    ('staff_manages_user', 'action',     'text'),
    ('staff_manages_user', 'changed_at', 'timestamp with time zone'),
    -- §3.12 row 10: assets
    ('assets', 'asset_id',          'bigint'),
    ('assets', 'owner_customer_id', 'bigint'),
    ('assets', 'brand',             'text'),
    ('assets', 'model',             'text'),
    ('assets', 'description',       'text'),
    -- §3.12 row 11: vehicles
    ('vehicles', 'asset_id',     'bigint'),
    ('vehicles', 'plate_number', 'text'),
    ('vehicles', 'make',         'text'),
    ('vehicles', 'model',        'text'),
    ('vehicles', 'year',         'integer'),
    ('vehicles', 'fuel_type',    'text'),
    ('vehicles', 'mileage',      'integer'),
    -- §3.12 row 12: household_assets
    ('household_assets', 'asset_id',       'bigint'),
    ('household_assets', 'appliance_type', 'text'),
    ('household_assets', 'serial_number',  'text'),
    -- §3.12 row 13: categories
    ('categories', 'category_id',              'smallint'),
    ('categories', 'name',                     'text'),
    ('categories', 'default_duration_minutes', 'integer'),
    -- §3.12 row 14: services
    ('services', 'service_id',                 'bigint'),
    ('services', 'category_id',                'smallint'),
    ('services', 'name',                       'text'),
    ('services', 'base_price',                 'numeric'),
    ('services', 'estimated_duration_minutes', 'integer'),
    -- §3.12 row 15: parts
    ('parts', 'part_id',      'bigint'),
    ('parts', 'name',         'text'),
    ('parts', 'colour',       'text'),
    ('parts', 'weight_grams', 'integer'),
    ('parts', 'brand',        'text'),
    ('parts', 'model_number', 'text'),
    -- §3.12 row 16: company_parts
    ('company_parts', 'company_id',    'bigint'),
    ('company_parts', 'part_id',       'bigint'),
    ('company_parts', 'unit_price',    'numeric'),
    ('company_parts', 'stock_qty',     'integer'),
    ('company_parts', 'reorder_level', 'integer'),
    ('company_parts', 'is_listed',     'boolean'),
    -- §3.12 row 17: technician_slots
    ('technician_slots', 'slot_id',       'bigint'),
    ('technician_slots', 'technician_id', 'bigint'),
    ('technician_slots', 'start_time',    'timestamp with time zone'),
    ('technician_slots', 'end_time',      'timestamp with time zone'),
    ('technician_slots', 'is_blocked',    'boolean'),
    -- §3.12 row 18: service_requests
    ('service_requests', 'service_request_id',   'bigint'),
    ('service_requests', 'customer_id',          'bigint'),
    ('service_requests', 'asset_id',             'bigint'),
    ('service_requests', 'service_id',           'bigint'),
    ('service_requests', 'slot_id',              'bigint'),
    ('service_requests', 'status',               'text'),
    ('service_requests', 'request_type',         'text'),
    ('service_requests', 'priority_level',       'text'),
    ('service_requests', 'location_governorate', 'text'),
    ('service_requests', 'location_district',    'text'),
    ('service_requests', 'location_city',        'text'),
    ('service_requests', 'location_street',      'text'),
    ('service_requests', 'budget',               'numeric'),
    ('service_requests', 'created_at',           'timestamp with time zone'),
    -- §3.12 row 19: request_events
    ('request_events', 'event_id',      'bigint'),
    ('request_events', 'request_id',    'bigint'),
    ('request_events', 'status',        'text'),
    ('request_events', 'happened_at',   'timestamp with time zone'),
    ('request_events', 'actor_user_id', 'bigint'),
    -- §3.12 row 20: bids
    ('bids', 'bid_id',            'bigint'),
    ('bids', 'request_id',        'bigint'),
    ('bids', 'technician_id',     'bigint'),
    ('bids', 'estimated_minutes', 'integer'),
    ('bids', 'status',            'text'),
    ('bids', 'bid_type',          'text'),
    ('bids', 'proposed_price',    'numeric'),
    -- §3.12 row 21: orders
    ('orders', 'order_id',           'bigint'),
    ('orders', 'company_id',         'bigint'),
    ('orders', 'placed_by_user_id',  'bigint'),
    ('orders', 'total_price',        'numeric'),
    ('orders', 'status',             'text'),
    ('orders', 'location_governorate', 'text'),
    ('orders', 'location_district',    'text'),
    ('orders', 'location_city',        'text'),
    ('orders', 'location_street',      'text'),
    ('orders', 'order_date',         'timestamp with time zone'),
    -- §3.12 row 22: order_items
    ('order_items', 'order_id',            'bigint'),
    ('order_items', 'part_id',             'bigint'),
    ('order_items', 'company_id',          'bigint'),
    ('order_items', 'qty',                 'integer'),
    ('order_items', 'unit_price_at_order', 'numeric'),
    -- §3.12 row 23: payments
    ('payments', 'payment_id',          'bigint'),
    ('payments', 'order_id',            'bigint'),
    ('payments', 'service_request_id',  'bigint'),
    ('payments', 'payer_user_id',       'bigint'),
    ('payments', 'payee_technician_id', 'bigint'),
    ('payments', 'payee_company_id',    'bigint'),
    ('payments', 'amount',              'numeric'),
    ('payments', 'method',              'text'),
    ('payments', 'status',              'text'),
    ('payments', 'created_at',          'timestamp with time zone'),
    -- §3.12 row 24: invoices
    ('invoices', 'invoice_id',    'bigint'),
    ('invoices', 'request_id',    'bigint'),
    ('invoices', 'technician_id', 'bigint'),
    ('invoices', 'amount',        'numeric'),
    ('invoices', 'status',        'text'),
    ('invoices', 'submitted_at',  'timestamp with time zone'),
    -- §3.12 row 25: reviews
    ('reviews', 'review_id',          'bigint'),
    ('reviews', 'reviewer_id',        'bigint'),
    ('reviews', 'rating',             'smallint'),
    ('reviews', 'comment',            'text'),
    ('reviews', 'review_date',        'timestamp with time zone'),
    ('reviews', 'customer_id',        'bigint'),
    ('reviews', 'technician_id',      'bigint'),
    ('reviews', 'company_id',         'bigint'),
    ('reviews', 'part_id',            'bigint'),
    ('reviews', 'service_id',         'bigint'),
    ('reviews', 'service_request_id', 'bigint'),
    ('reviews', 'order_id',           'bigint'),
    -- §3.12 row 26: chat_sessions
    ('chat_sessions', 'session_id',   'bigint'),
    ('chat_sessions', 'initiator_id', 'bigint'),
    ('chat_sessions', 'receiver_id',  'bigint'),
    ('chat_sessions', 'status',       'text'),
    ('chat_sessions', 'created_at',   'timestamp with time zone'),
    ('chat_sessions', 'updated_at',   'timestamp with time zone'),
    -- §3.12 row 27: messages
    ('messages', 'session_id',   'bigint'),
    ('messages', 'message_id',   'integer'),
    ('messages', 'sender_role',  'character'),
    ('messages', 'content',      'text'),
    ('messages', 'is_read',      'boolean'),
    ('messages', 'created_at',   'timestamp with time zone'),
    ('messages', 'updated_at',   'timestamp with time zone'),
    -- §3.12 row 28: badges
    ('badges', 'badge_id',              'bigint'),
    ('badges', 'name',                  'text'),
    ('badges', 'icon_url',              'text'),
    ('badges', 'criteria',              'text'),
    ('badges', 'category',              'text'),
    ('badges', 'metric',                'text'),
    ('badges', 'threshold',             'integer'),
    ('badges', 'points_value',          'integer'),
    ('badges', 'prerequisite_badge_id', 'bigint'),
    ('badges', 'tier_label',            'text'),
    -- §3.12 row 29: user_badges
    ('user_badges', 'user_id',        'bigint'),
    ('user_badges', 'badge_id',       'bigint'),
    ('user_badges', 'earned_date',    'date'),
    ('user_badges', 'points_awarded', 'integer'),
    ('user_badges', 'source_type',    'text'),
    ('user_badges', 'source_id',      'bigint'),
    -- §3.12 row 30: point_rules
    ('point_rules', 'rule_id',         'smallint'),
    ('point_rules', 'action',          'text'),
    ('point_rules', 'base_points',     'integer'),
    ('point_rules', 'daily_cap',       'integer'),
    ('point_rules', 'applies_to_role', 'text'),
    ('point_rules', 'is_penalty',      'boolean'),
    -- §3.12 row 31: points_ledger
    ('points_ledger', 'ledger_id',   'bigint'),
    ('points_ledger', 'user_id',     'bigint'),
    ('points_ledger', 'delta',       'integer'),
    ('points_ledger', 'reason',      'text'),
    ('points_ledger', 'rule_id',     'smallint'),
    ('points_ledger', 'source_type', 'text'),
    ('points_ledger', 'source_id',   'bigint'),
    ('points_ledger', 'created_at',  'timestamp with time zone'),
    ('points_ledger', 'expires_at',  'timestamp with time zone'),
    -- §3.12 row 32: tiers
    ('tiers', 'tier_name',           'text'),
    ('tiers', 'min_lifetime_points', 'integer'),
    ('tiers', 'privileges',          'jsonb'),
    -- §3.12 row 33: challenges
    ('challenges', 'challenge_id',   'bigint'),
    ('challenges', 'title',          'text'),
    ('challenges', 'metric',         'text'),
    ('challenges', 'target_value',   'integer'),
    ('challenges', 'reward_points',  'integer'),
    ('challenges', 'starts_at',      'timestamp with time zone'),
    ('challenges', 'ends_at',        'timestamp with time zone'),
    -- §3.12 row 34: user_challenges
    ('user_challenges', 'user_id',      'bigint'),
    ('user_challenges', 'challenge_id', 'bigint'),
    ('user_challenges', 'progress',     'integer'),
    ('user_challenges', 'joined_at',    'timestamp with time zone'),
    ('user_challenges', 'completed_at', 'timestamp with time zone'),
    -- §3.12 row 35: rewards
    ('rewards', 'reward_id',    'bigint'),
    ('rewards', 'name',         'text'),
    ('rewards', 'point_cost',   'integer'),
    ('rewards', 'discount_egp', 'numeric'),
    ('rewards', 'applies_to',   'text'),
    ('rewards', 'stock',        'integer'),
    -- §3.12 row 36: redemptions
    ('redemptions', 'redemption_id', 'bigint'),
    ('redemptions', 'user_id',       'bigint'),
    ('redemptions', 'reward_id',     'bigint'),
    ('redemptions', 'redeemed_at',   'timestamp with time zone'),
    ('redemptions', 'status',        'text'),
    ('redemptions', 'payment_id',    'bigint'),
    -- §3.12 row 37: support_tickets
    ('support_tickets', 'ticket_id',         'bigint'),
    ('support_tickets', 'author_user_id',    'bigint'),
    ('support_tickets', 'assigned_staff_id', 'bigint'),
    ('support_tickets', 'ticket_kind',       'text'),
    ('support_tickets', 'subject',           'text'),
    ('support_tickets', 'body',              'text'),
    ('support_tickets', 'status',            'text'),
    ('support_tickets', 'is_escalated',      'boolean'),
    ('support_tickets', 'created_at',        'timestamp with time zone'),
    ('support_tickets', 'closed_at',         'timestamp with time zone'),
    -- §3.12 row 38: disputes
    ('disputes', 'dispute_id',  'bigint'),
    ('disputes', 'payment_id',  'bigint'),
    ('disputes', 'request_id',  'bigint'),
    ('disputes', 'raised_by',   'bigint'),
    ('disputes', 'status',      'text'),
    ('disputes', 'resolution',  'text'),
    ('disputes', 'resolved_at', 'timestamp with time zone'),
    -- §3.12 row 39: audit_logs
    ('audit_logs', 'log_id',        'bigint'),
    ('audit_logs', 'actor_user_id', 'bigint'),
    ('audit_logs', 'action',        'text'),
    ('audit_logs', 'entity_name',   'text'),
    ('audit_logs', 'entity_id',     'bigint'),
    ('audit_logs', 'before',        'jsonb'),
    ('audit_logs', 'after',         'jsonb'),
    ('audit_logs', 'created_at',    'timestamp with time zone'),
    -- §3.12 row 40: notifications
    ('notifications', 'notification_id', 'bigint'),
    ('notifications', 'user_id',         'bigint'),
    ('notifications', 'kind',            'text'),
    ('notifications', 'payload',         'jsonb'),
    ('notifications', 'is_read',         'boolean'),
    ('notifications', 'created_at',      'timestamp with time zone');

DO $$
DECLARE missing record;
BEGIN
    FOR missing IN
        SELECT e.table_name, e.column_name, e.data_type
        FROM expected_column e
        WHERE NOT EXISTS (
            SELECT 1
            FROM information_schema.columns c
            WHERE c.table_schema = 'public'
              AND c.table_name = e.table_name
              AND c.column_name = e.column_name
              AND c.data_type = e.data_type
        )
    LOOP
        RAISE EXCEPTION 'missing or mistyped column %.% (expected %)',
            missing.table_name, missing.column_name, missing.data_type;
    END LOOP;
END $$;

-- The other direction matters as much: a column nobody put in the report would
-- make the model 41 things instead of 40. This catches that.
DO $$
DECLARE extra record;
BEGIN
    FOR extra IN
        SELECT c.table_name, c.column_name
        FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.table_name IN (
              'users', 'staff', 'customers', 'companies', 'technicians',
              'technician_skills', 'technician_qualifications',
              'family_links', 'staff_manages_user', 'assets', 'vehicles',
              'household_assets', 'categories', 'services', 'parts',
              'company_parts', 'technician_slots',
              'service_requests', 'request_events', 'bids', 'orders',
              'order_items', 'payments', 'invoices', 'reviews',
              'chat_sessions', 'messages', 'badges', 'user_badges',
              'point_rules', 'points_ledger', 'tiers', 'challenges',
              'user_challenges', 'rewards', 'redemptions',
              'support_tickets', 'disputes', 'audit_logs', 'notifications'
          )
          AND NOT EXISTS (
              SELECT 1 FROM expected_column e
              WHERE e.table_name = c.table_name AND e.column_name = c.column_name
          )
    LOOP
        RAISE EXCEPTION 'column %.% is not in report §3.12', extra.table_name, extra.column_name;
    END LOOP;
END $$;

-- §7.1 C01-C06, by name, so the error message names the rule that is missing.
DO $$
DECLARE want text;
BEGIN
    FOREACH want IN ARRAY ARRAY[
        'pk_users',
        'uq_users_email',
        'uq_users_phone_number',
        'ck_users_user_type',
        'ck_users_hashed_password',
        'ck_staff_role',
        'ck_companies_company_type',
        'uq_companies_company_name',
        'uq_companies_registration_number',
        'uq_companies_tax_number',
        'uq_companies_website',
        'ck_family_links_pair_order',
        'ck_staff_manages_user_action',
        'uq_vehicles_plate_number',
        'uq_household_assets_serial_number',
        'uq_categories_name',
        'ck_technician_slots_end_after_start',
        'uq_technician_slots_technician_id_start_time',
        'ex_technician_slots_no_overlap',
        'pk_service_requests',
        'uq_service_requests_slot_id',
        'ck_service_requests_status',
        'ck_service_requests_request_type',
        'ck_service_requests_priority_level',
        'pk_request_events',
        'ck_request_events_status',
        'pk_bids',
        'ck_bids_price_and_minutes',
        'ck_bids_status',
        'ck_bids_bid_type',
        'pk_orders',
        'uq_orders_order_id_company_id',
        'ck_orders_total_price',
        'ck_orders_status',
        'pk_order_items',
        'ck_order_items_qty_and_price',
        'pk_payments',
        'ck_payments_one_subject',
        'ck_payments_payee_matches_subject',
        'ck_payments_amount_positive',
        'ck_payments_method',
        'ck_payments_status',
        'pk_invoices',
        'uq_invoices_request_id',
        'ck_invoices_status',
        'pk_reviews',
        'ck_reviews_one_subject',
        'ck_reviews_rating_range',
        'pk_chat_sessions',
        'ck_chat_sessions_distinct_participants',
        'ck_chat_sessions_status',
        'pk_messages',
        'ck_messages_sender_role',
        'ck_messages_content_nonempty',
        'pk_badges',
        'uq_badges_name',
        'uq_badges_icon_url',
        'uq_badges_criteria',
        'ck_badges_category',
        'ck_badges_metric',
        'ck_badges_tier_label',
        'pk_point_rules',
        'uq_point_rules_action',
        'uq_tiers_min_lifetime_points',
        'pk_challenges',
        'ck_challenges_metric',
        'pk_user_badges',
        'pk_points_ledger',
        'ck_points_ledger_source_type',
        'pk_user_challenges',
        'pk_rewards',
        'ck_rewards_values',
        'ck_rewards_applies_to',
        'pk_redemptions',
        'uq_redemptions_payment_id_user_id',
        'ck_redemptions_fulfilled_iff_payment',
        'ck_redemptions_status',
        'pk_support_tickets',
        'ck_support_tickets_kind',
        'ck_support_tickets_status',
        'pk_disputes',
        'ck_disputes_concerns_something',
        'ck_disputes_status',
        'pk_audit_logs',
        'pk_notifications'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = want
        ) THEN
            RAISE EXCEPTION 'constraint % is missing (report §7.1)', want;
        END IF;
    END LOOP;
END $$;

-- §5 item 23: no account row can exist without a hash, and the hash is long
-- enough to be a bcrypt digest rather than a password (C03).
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users'
          AND column_name = 'hashed_password' AND is_nullable = 'YES'
    ) THEN
        RAISE EXCEPTION 'users.hashed_password must be NOT NULL';
    END IF;
END $$;

-- C03 itself: a raw password cannot be stored even if the application asks.
DO $$
BEGIN
    BEGIN
        INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
        VALUES ('customer', 'c03@example.com', '+201000000001', 'short', 'C', 'Three');
        RAISE EXCEPTION 'C03 did not reject a short password value';
    EXCEPTION
        WHEN check_violation THEN NULL; -- the rule fired, which is what we want
    END;
END $$;

-- C02: a fifth account type must be refused.
DO $$
BEGIN
    BEGIN
        INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
        VALUES ('supplier', 'c02@example.com', '+201000000002',
                '$2b$12$0123456789012345678901234567890123456789012345678901', 'C', 'Two');
        RAISE EXCEPTION 'C02 did not reject the extra account type';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;
END $$;

-- C06: two companies cannot share a name (D-030, the sign-up form matches on it).
DO $$
DECLARE a_user bigint;
DECLARE b_user bigint;
BEGIN
    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('company', 'c06a@example.com', '+201000000003',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'A', 'Co')
    RETURNING user_id INTO a_user;

    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('company', 'c06b@example.com', '+201000000004',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'B', 'Co')
    RETURNING user_id INTO b_user;

    INSERT INTO companies (user_id, company_name, registration_number, tax_number, company_type,
                           owner_first_name, owner_last_name)
    VALUES (a_user, 'Nile Motors', 'REG-1', 'TAX-1', 'both', 'A', 'Co');

    BEGIN
        INSERT INTO companies (user_id, company_name, registration_number, tax_number, company_type,
                               owner_first_name, owner_last_name)
        VALUES (b_user, 'Nile Motors', 'REG-2', 'TAX-2', 'both', 'B', 'Co');
        RAISE EXCEPTION 'C06 did not reject a duplicate company_name';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;
END $$;

-- C28 (D-082): the reversed pair is refused, the canonical pair is accepted,
-- and the link then goes with either customer (CASCADE on both FKs).
DO $$
DECLARE cust_a bigint;
DECLARE cust_b bigint;
DECLARE staff_user bigint;
BEGIN
    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('customer', 'fam-a@example.com', '+201000000101',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Fam', 'A')
    RETURNING user_id INTO cust_a;
    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('customer', 'fam-b@example.com', '+201000000102',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Fam', 'B')
    RETURNING user_id INTO cust_b;
    INSERT INTO customers (user_id) VALUES (cust_a), (cust_b);

    BEGIN
        INSERT INTO family_links (customer_a_id, customer_b_id) VALUES (cust_b, cust_a);
        RAISE EXCEPTION 'C28 did not reject the reversed pair';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO family_links (customer_a_id, customer_b_id)
    VALUES (least(cust_a, cust_b), greatest(cust_a, cust_b));

    DELETE FROM users WHERE user_id = cust_b;
    IF EXISTS (SELECT 1 FROM family_links WHERE customer_a_id = cust_a) THEN
        RAISE EXCEPTION 'family_links did not cascade with the customer';
    END IF;

    -- staff_manages_user.action is a closed domain (report §3.12.2), and its
    -- history rows RESTRICT deletion of the staff account (D-082).
    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('staff', 'fam-staff@example.com', '+201000000103',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Fam', 'Staff')
    RETURNING user_id INTO staff_user;
    INSERT INTO staff (user_id, role) VALUES (staff_user, 'admin');

    BEGIN
        INSERT INTO staff_manages_user (staff_id, user_id, action)
        VALUES (staff_user, cust_a, 'banned');
        RAISE EXCEPTION 'staff_manages_user accepted an action outside report §3.12.2';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO staff_manages_user (staff_id, user_id, action)
    VALUES (staff_user, cust_a, 'verified');

    BEGIN
        DELETE FROM users WHERE user_id = staff_user;
        RAISE EXCEPTION 'staff_manages_user history did not restrict deleting the staff account';
    EXCEPTION
        WHEN restrict_violation THEN NULL; -- explicit ON DELETE RESTRICT (23001)
    END;
END $$;

-- C07-C09: slot range, natural key and the no-overlap EXCLUDE. The duplicate
-- start is rejected by C08 and/or C09 (the two necessarily coincide for a
-- valid range), so either unique or exclusion violation proves the rejection.
DO $$
DECLARE tech_a bigint;
DECLARE tech_b bigint;
BEGIN
    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('technician', 'slot-a@example.com', '+201000000201',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Slot', 'A')
    RETURNING user_id INTO tech_a;
    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('technician', 'slot-b@example.com', '+201000000202',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Slot', 'B')
    RETURNING user_id INTO tech_b;
    INSERT INTO technicians (user_id) VALUES (tech_a), (tech_b);

    INSERT INTO technician_slots (technician_id, start_time, end_time)
    VALUES (tech_a, '2026-01-05 09:00+00', '2026-01-05 10:00+00');

    BEGIN
        INSERT INTO technician_slots (technician_id, start_time, end_time)
        VALUES (tech_a, '2026-01-05 12:00+00', '2026-01-05 11:00+00');
        RAISE EXCEPTION 'C07 did not reject end_time <= start_time';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO technician_slots (technician_id, start_time, end_time)
        VALUES (tech_a, '2026-01-05 09:00+00', '2026-01-05 10:30+00');
        RAISE EXCEPTION 'C08/C09 did not reject a duplicate slot start';
    EXCEPTION
        WHEN unique_violation THEN NULL;
        WHEN exclusion_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO technician_slots (technician_id, start_time, end_time)
        VALUES (tech_a, '2026-01-05 09:30+00', '2026-01-05 10:30+00');
        RAISE EXCEPTION 'C09 did not reject an overlapping slot for the same technician';
    EXCEPTION
        WHEN exclusion_violation THEN NULL;
    END;

    -- The exclusion is per technician: the same time for somebody else is fine.
    INSERT INTO technician_slots (technician_id, start_time, end_time)
    VALUES (tech_b, '2026-01-05 09:30+00', '2026-01-05 10:30+00');
END $$;

-- Plate and category-name uniqueness (§3.12 rows 11, 13), and report §7.3:
-- an asset's owner customer cannot be deleted out from under it (RESTRICT).
DO $$
DECLARE owner bigint;
DECLARE asset_one bigint;
DECLARE asset_two bigint;
BEGIN
    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('customer', 'asset-owner@example.com', '+201000000301',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Asset', 'Owner')
    RETURNING user_id INTO owner;
    INSERT INTO customers (user_id) VALUES (owner);

    INSERT INTO assets (owner_customer_id) VALUES (owner) RETURNING asset_id INTO asset_one;
    INSERT INTO assets (owner_customer_id) VALUES (owner) RETURNING asset_id INTO asset_two;
    INSERT INTO vehicles (asset_id, plate_number) VALUES (asset_one, 'plate-001');

    BEGIN
        INSERT INTO vehicles (asset_id, plate_number) VALUES (asset_two, 'plate-001');
        RAISE EXCEPTION 'vehicles accepted a duplicate plate_number';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    BEGIN
        DELETE FROM users WHERE user_id = owner;
        RAISE EXCEPTION 'assets did not restrict deleting the owner customer (report §7.3)';
    EXCEPTION
        WHEN restrict_violation THEN NULL; -- explicit ON DELETE RESTRICT (23001)
    END;

    INSERT INTO categories (name, default_duration_minutes) VALUES ('Engine repair', 60);
    BEGIN
        INSERT INTO categories (name, default_duration_minutes) VALUES ('Engine repair', 30);
        RAISE EXCEPTION 'categories accepted a duplicate name';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;
END $$;

-- C30's append-only RULEs (pg_rewrite, not pg_constraint) and C13's partial
-- unique index exist beside their tables.
DO $$
BEGIN
    IF (SELECT count(*) FROM pg_rules
        WHERE schemaname = 'public' AND tablename = 'points_ledger'
          AND rulename IN ('points_ledger_no_update', 'points_ledger_no_delete')) <> 2 THEN
        RAISE EXCEPTION 'C30: the points_ledger append-only rules are missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_indexes
                   WHERE schemaname = 'public' AND indexname = 'uq_bids_one_accepted_per_request') THEN
        RAISE EXCEPTION 'C13: the one-accepted-bid partial index is missing';
    END IF;
END $$;

-- C10-C13: slot uniqueness, request domains, bid positivity and one winner.
-- This block also lays down the fixtures later blocks look up by email.
DO $$
DECLARE cust bigint;
DECLARE tech bigint;
DECLARE svc bigint;
DECLARE cat smallint;
DECLARE slot bigint;
DECLARE req bigint;
DECLARE bid1 bigint;
DECLARE bid2 bigint;
BEGIN
    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('customer', 'fix-customer@example.com', '+201000000401',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Fix', 'Customer')
    RETURNING user_id INTO cust;
    INSERT INTO customers (user_id) VALUES (cust);

    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('technician', 'fix-tech@example.com', '+201000000402',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Fix', 'Tech')
    RETURNING user_id INTO tech;
    INSERT INTO technicians (user_id) VALUES (tech);

    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('technician', 'fix-tech2@example.com', '+201000000403',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Fix', 'TechTwo')
    RETURNING user_id INTO tech;
    INSERT INTO technicians (user_id)
    SELECT user_id FROM users WHERE email = 'fix-tech2@example.com';

    INSERT INTO categories (name, default_duration_minutes) VALUES ('Fixture category', 60)
    RETURNING category_id INTO cat;
    INSERT INTO services (category_id, name, base_price) VALUES (cat, 'Fixture service', 500)
    RETURNING service_id INTO svc;

    INSERT INTO technician_slots (technician_id, start_time, end_time)
    VALUES ((SELECT user_id FROM users WHERE email = 'fix-tech@example.com'),
            '2027-01-05 09:00+00', '2027-01-05 10:00+00')
    RETURNING slot_id INTO slot;

    INSERT INTO service_requests (customer_id, service_id, slot_id, request_type)
    VALUES (cust, svc, slot, 'direct') RETURNING service_request_id INTO req;

    BEGIN
        INSERT INTO service_requests (customer_id, service_id, slot_id, request_type)
        VALUES (cust, svc, slot, 'direct');
        RAISE EXCEPTION 'C10 did not reject a second request on one slot';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO service_requests (customer_id, service_id, request_type, status)
        VALUES (cust, svc, 'posted', 'pending');
        RAISE EXCEPTION 'C11 did not reject a status outside §3.12.2';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO service_requests (customer_id, service_id, request_type)
    VALUES (cust, svc, 'posted') RETURNING service_request_id INTO req;

    BEGIN
        INSERT INTO bids (request_id, technician_id, estimated_minutes, bid_type, proposed_price)
        VALUES (req, (SELECT user_id FROM users WHERE email = 'fix-tech@example.com'), 60, 'fixed', 0);
        RAISE EXCEPTION 'C12 did not reject a zero-price bid';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO bids (request_id, technician_id, estimated_minutes, bid_type, proposed_price, status)
    VALUES (req, (SELECT user_id FROM users WHERE email = 'fix-tech@example.com'), 60, 'fixed', 700, 'accepted')
    RETURNING bid_id INTO bid1;
    INSERT INTO bids (request_id, technician_id, estimated_minutes, bid_type, proposed_price, status)
    VALUES (req, (SELECT user_id FROM users WHERE email = 'fix-tech2@example.com'), 90, 'fixed', 650, 'pending')
    RETURNING bid_id INTO bid2;

    BEGIN
        UPDATE bids SET status = 'accepted' WHERE bid_id = bid2;
        RAISE EXCEPTION 'C13 did not reject a second accepted bid';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    -- C25: one invoice per request.
    INSERT INTO invoices (request_id, technician_id, amount)
    VALUES (req, (SELECT user_id FROM users WHERE email = 'fix-tech@example.com'), 700);
    BEGIN
        INSERT INTO invoices (request_id, technician_id, amount)
        VALUES (req, (SELECT user_id FROM users WHERE email = 'fix-tech@example.com'), 700);
        RAISE EXCEPTION 'C25 did not reject a second invoice for one request';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;
END $$;

-- C16-C20: the composite order-line pinning and the payment subject/payee rules.
DO $$
DECLARE cust bigint;
DECLARE comp_a bigint;
DECLARE comp_b bigint;
DECLARE part_a bigint;
DECLARE part_b bigint;
DECLARE part_c bigint;
DECLARE ord bigint;
DECLARE req bigint;
DECLARE pay bigint;
BEGIN
    SELECT user_id INTO cust FROM users WHERE email = 'fix-customer@example.com';

    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('company', 'fix-comp-a@example.com', '+201000000501',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Fix', 'A')
    RETURNING user_id INTO comp_a;
    INSERT INTO companies (user_id, company_name, registration_number, tax_number, company_type,
                           owner_first_name, owner_last_name)
    VALUES (comp_a, 'Fix Motors A', 'REG-FIX-A', 'TAX-FIX-A', 'both', 'Fix', 'A');

    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('company', 'fix-comp-b@example.com', '+201000000502',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Fix', 'B')
    RETURNING user_id INTO comp_b;
    INSERT INTO companies (user_id, company_name, registration_number, tax_number, company_type,
                           owner_first_name, owner_last_name)
    VALUES (comp_b, 'Fix Motors B', 'REG-FIX-B', 'TAX-FIX-B', 'both', 'Fix', 'B');

    INSERT INTO parts (name) VALUES ('Fixture part A') RETURNING part_id INTO part_a;
    INSERT INTO parts (name) VALUES ('Fixture part B') RETURNING part_id INTO part_b;
    INSERT INTO company_parts (company_id, part_id, unit_price, stock_qty)
    VALUES (comp_a, part_a, 100, 10), (comp_b, part_b, 200, 5);
    -- A second listed part for company A, so the C17 probe below is not
    -- stopped by the order_items PK before its CHECK can fire.
    INSERT INTO parts (name) VALUES ('Fixture part C') RETURNING part_id INTO part_c;
    INSERT INTO company_parts (company_id, part_id, unit_price, stock_qty)
    VALUES (comp_a, part_c, 300, 7);

    INSERT INTO orders (company_id, placed_by_user_id) VALUES (comp_a, cust)
    RETURNING order_id INTO ord;

    INSERT INTO order_items (order_id, part_id, company_id, qty, unit_price_at_order)
    VALUES (ord, part_a, comp_a, 2, 100);

    BEGIN
        -- C16: company A's order cannot carry company B's part.
        INSERT INTO order_items (order_id, part_id, company_id, qty, unit_price_at_order)
        VALUES (ord, part_b, comp_a, 1, 200);
        RAISE EXCEPTION 'C16 did not reject a line naming another company''s part';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO order_items (order_id, part_id, company_id, qty, unit_price_at_order)
        VALUES (ord, part_c, comp_b, 1, 100);
        RAISE EXCEPTION 'C16 did not reject a line naming another company than the order''s';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO order_items (order_id, part_id, company_id, qty, unit_price_at_order)
        VALUES (ord, part_c, comp_a, 0, 300);
        RAISE EXCEPTION 'C17 did not reject a zero-quantity line';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    SELECT service_request_id INTO req FROM service_requests
    WHERE customer_id = cust AND request_type = 'posted' LIMIT 1;

    BEGIN
        INSERT INTO payments (payer_user_id, amount, method, status)
        VALUES (cust, 100, 'card', 'held');
        RAISE EXCEPTION 'C18 did not reject a payment with no subject';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO payments (order_id, payer_user_id, payee_company_id, payee_technician_id,
                              amount, method, status)
        VALUES (ord, cust, comp_a, cust, 200, 'card', 'held');
        RAISE EXCEPTION 'C19 did not reject a payee that does not match the subject';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO payments (order_id, payer_user_id, payee_company_id, amount, method, status)
        VALUES (ord, cust, comp_a, 0, 'card', 'held');
        RAISE EXCEPTION 'C20 did not reject a zero-amount payment';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO payments (order_id, payer_user_id, payee_company_id, amount, method, status)
    VALUES (ord, cust, comp_a, 200, 'card', 'held') RETURNING payment_id INTO pay;

    -- A service payment with its payee is the C18/C19-valid shape.
    INSERT INTO payments (service_request_id, payer_user_id, payee_technician_id, amount, method, status)
    VALUES (req, cust, (SELECT user_id FROM users WHERE email = 'fix-tech@example.com'), 700, 'wallet', 'held');
END $$;

-- C21-C24: review XOR and rating, chat participants, message shape.
DO $$
DECLARE cust bigint;
DECLARE tech bigint;
DECLARE sess bigint;
BEGIN
    SELECT user_id INTO cust FROM users WHERE email = 'fix-customer@example.com';
    SELECT user_id INTO tech FROM users WHERE email = 'fix-tech@example.com';

    BEGIN
        INSERT INTO reviews (reviewer_id, rating, customer_id, technician_id)
        VALUES (cust, 5, cust, tech);
        RAISE EXCEPTION 'C21 did not reject a review with two subjects';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO reviews (reviewer_id, rating, technician_id) VALUES (cust, 6, tech);
        RAISE EXCEPTION 'C22 did not reject a rating above 5';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO reviews (reviewer_id, rating, technician_id) VALUES (cust, 5, tech);

    BEGIN
        INSERT INTO chat_sessions (initiator_id, receiver_id) VALUES (cust, cust);
        RAISE EXCEPTION 'C24 did not reject a session with oneself';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO chat_sessions (initiator_id, receiver_id) VALUES (cust, tech)
    RETURNING session_id INTO sess;

    BEGIN
        INSERT INTO messages (session_id, message_id, sender_role, content)
        VALUES (sess, 1, 'x', 'Hello');
        RAISE EXCEPTION 'C23 did not reject a sender_role outside (i, r)';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO messages (session_id, message_id, sender_role, content)
        VALUES (sess, 1, 'i', '');
        RAISE EXCEPTION 'C23 did not reject empty message content';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO messages (session_id, message_id, sender_role, content)
    VALUES (sess, 1, 'i', 'Hello');
END $$;

-- C26, C27, C29-C32: badge candidate keys, one award per badge, the dispute
-- subject rule, append-only ledger, reward values and the redemption key.
DO $$
DECLARE cust bigint;
DECLARE badge bigint;
DECLARE ledger bigint;
DECLARE reward bigint;
DECLARE pay bigint;
BEGIN
    SELECT user_id INTO cust FROM users WHERE email = 'fix-customer@example.com';

    INSERT INTO badges (name, icon_url, criteria)
    VALUES ('Fixture badge', '/badges/fixture.svg', 'Fixture criteria')
    RETURNING badge_id INTO badge;

    BEGIN
        INSERT INTO badges (name, icon_url, criteria)
        VALUES ('Fixture badge', '/badges/other.svg', 'Other criteria');
        RAISE EXCEPTION 'C26 did not reject a duplicate badge name';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    INSERT INTO user_badges (user_id, badge_id, points_awarded) VALUES (cust, badge, 50);
    BEGIN
        INSERT INTO user_badges (user_id, badge_id, points_awarded) VALUES (cust, badge, 50);
        RAISE EXCEPTION 'C27 did not reject a second award of one badge';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    INSERT INTO points_ledger (user_id, delta, reason, source_type, source_id)
    VALUES (cust, 50, 'Fixture badge', 'user_badges', badge)
    RETURNING ledger_id INTO ledger;

    -- C30: the rule turns UPDATE/DELETE into no-ops (T7 raises too, from 018).
    UPDATE points_ledger SET delta = 999 WHERE ledger_id = ledger;
    IF (SELECT delta FROM points_ledger WHERE ledger_id = ledger) <> 50 THEN
        RAISE EXCEPTION 'C30: an UPDATE rewrote a ledger row';
    END IF;
    DELETE FROM points_ledger WHERE ledger_id = ledger;
    IF NOT EXISTS (SELECT 1 FROM points_ledger WHERE ledger_id = ledger) THEN
        RAISE EXCEPTION 'C30: a DELETE removed a ledger row';
    END IF;

    BEGIN
        INSERT INTO disputes (raised_by) VALUES (cust);
        RAISE EXCEPTION 'C29 did not reject a dispute about nothing';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO rewards (name, point_cost, discount_egp, applies_to, stock)
        VALUES ('Fixture reward', 0, 50, 'services', 10);
        RAISE EXCEPTION 'C31 did not reject a zero point cost';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO rewards (name, point_cost, discount_egp, applies_to, stock)
    VALUES ('Fixture reward', 50, 50, 'services', 10) RETURNING reward_id INTO reward;

    SELECT payment_id INTO pay FROM payments WHERE payer_user_id = cust AND order_id IS NOT NULL LIMIT 1;

    BEGIN
        INSERT INTO redemptions (user_id, reward_id, status, payment_id)
        VALUES (cust, reward, 'fulfilled', NULL);
        RAISE EXCEPTION 'C32 did not reject a fulfilled redemption with no payment';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO redemptions (user_id, reward_id, status, payment_id)
        VALUES (cust, reward, 'pending', pay);
        RAISE EXCEPTION 'C32 did not reject a pending redemption naming a payment';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    INSERT INTO redemptions (user_id, reward_id, status, payment_id)
    VALUES (cust, reward, 'fulfilled', pay);

    BEGIN
        INSERT INTO redemptions (user_id, reward_id, status, payment_id)
        VALUES (cust, reward, 'fulfilled', pay);
        RAISE EXCEPTION 'C32 did not reject a second redemption of one account on one payment';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    -- Notifications cascade with their recipient (report §7.3); a throwaway
    -- user proves it without touching the transactional fixtures above.
    INSERT INTO users (user_type, email, phone_number, hashed_password, first_name, last_name)
    VALUES ('customer', 'fix-notify@example.com', '+201000000601',
            '$2b$12$0123456789012345678901234567890123456789012345678901', 'Fix', 'Notify');
    INSERT INTO notifications (user_id, kind)
    SELECT user_id, 'fixture' FROM users WHERE email = 'fix-notify@example.com';
    DELETE FROM users WHERE email = 'fix-notify@example.com';
    IF EXISTS (SELECT 1 FROM notifications WHERE kind = 'fixture') THEN
        RAISE EXCEPTION 'notifications did not cascade with their user (report §7.3)';
    END IF;
END $$;

ROLLBACK;
