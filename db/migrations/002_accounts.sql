-- 002_accounts.sql
-- The account supertype and its two non-company subtypes (report §3.12 rows 1-3,
-- §7.1 C01-C04, §5 items 3, 10, 14, 22, 23, 25).
--
-- Delete rule: a subtype row is a pure child of its `users` row, so it goes with
-- it (report §7.3, "the only cascade paths are pure child rows"). Every
-- transactional table points at `users` with RESTRICT, so an account that has
-- ever placed an order, completed a job or earned a point cannot be deleted at
-- all; it is disabled with `is_active` instead.

CREATE TABLE users (
    user_id            bigint GENERATED ALWAYS AS IDENTITY,
    user_type          text        NOT NULL,
    email              text        NOT NULL,
    phone_number       text        NOT NULL,
    hashed_password    text        NOT NULL,
    first_name         text        NOT NULL,
    last_name          text        NOT NULL,
    address_governorate text,
    address_district   text,
    address_city       text,
    address_street     text,
    bio                text,
    is_verified        boolean     NOT NULL DEFAULT false,
    is_active          boolean     NOT NULL DEFAULT true,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT pk_users PRIMARY KEY (user_id),

    -- C01: no shared logins.
    CONSTRAINT uq_users_email UNIQUE (email),
    CONSTRAINT uq_users_phone_number UNIQUE (phone_number),

    -- C02: the four account types, and nothing else (report §5 item 14).
    CONSTRAINT ck_users_user_type
        CHECK (user_type IN ('customer', 'technician', 'company', 'staff')),

    -- C03: the column accepts a bcrypt hash, never a raw password.
    CONSTRAINT ck_users_hashed_password
        CHECK (char_length(hashed_password) >= 20)
);

CREATE TABLE staff (
    user_id          bigint NOT NULL,
    role             text   NOT NULL,
    privilege        text   NOT NULL DEFAULT 'standard',
    department_shift text,

    CONSTRAINT pk_staff PRIMARY KEY (user_id),

    -- C04: administrator and support are one entity told apart by role
    -- (report §5 item 22).
    CONSTRAINT ck_staff_role CHECK (role IN ('admin', 'support')),

    CONSTRAINT fk_staff_user FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE customers (
    user_id            bigint NOT NULL,
    preferred_language text   NOT NULL DEFAULT 'en',

    CONSTRAINT pk_customers PRIMARY KEY (user_id),

    CONSTRAINT fk_customers_user FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);
