-- 003_companies.sql
-- Company accounts (report §3.12 row 5, §7.1 C05-C06, §5 items 7-8).
-- The Supplier entity of the original design is absorbed here (report §5 item 14,
-- PLAN.md §8 item 6): its capability is `company_type`.

CREATE TABLE companies (
    user_id             bigint NOT NULL,
    company_name        text   NOT NULL,
    registration_number text   NOT NULL,
    tax_number          text   NOT NULL,
    website             text,
    business_category   text,
    company_type        text   NOT NULL,
    owner_first_name    text   NOT NULL,
    owner_last_name     text   NOT NULL,

    CONSTRAINT pk_companies PRIMARY KEY (user_id),

    -- C06: a technician names their company at sign-up, so the name is unique
    -- (D-030); the registry keys are unique as they were in the original design.
    CONSTRAINT uq_companies_company_name UNIQUE (company_name),
    CONSTRAINT uq_companies_registration_number UNIQUE (registration_number),
    CONSTRAINT uq_companies_tax_number UNIQUE (tax_number),
    CONSTRAINT uq_companies_website UNIQUE (website),

    -- C05: supplier-only and both-type companies keep the old Supplier's ability
    -- to sell parts; a technician-only company cannot.
    CONSTRAINT ck_companies_company_type
        CHECK (company_type IN ('technician_only', 'supplier_only', 'both')),

    CONSTRAINT fk_companies_user FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);
