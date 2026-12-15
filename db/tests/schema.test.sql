-- db/tests/schema.test.sql
-- Column and constraint parity for the account half of the model.
-- Source of truth: report §3.12 rows 1-7 and §7.1 C01-C06.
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
    ('technician_qualifications', 'qualification', 'text');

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
              'technician_skills', 'technician_qualifications'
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
        'uq_companies_website'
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

ROLLBACK;
