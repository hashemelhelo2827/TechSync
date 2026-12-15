-- db/tests/schema.test.sql
-- Column and constraint parity for the relations built so far: the account
-- half (rows 1-7) plus relationships, assets, catalog, inventory and
-- scheduling (rows 8-17, migrations 005-009).
-- Source of truth: report §3.12 and §7.1 (C01-C09, C28).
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
    ('technician_slots', 'is_blocked',    'boolean');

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
              'company_parts', 'technician_slots'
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
        'ex_technician_slots_no_overlap'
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

ROLLBACK;
