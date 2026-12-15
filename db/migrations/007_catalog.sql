-- 007_catalog.sql
-- Categories, services and parts (report §3.12 rows 13-15, §3.3, §7.3, §7.4,
-- §5 items 13, 26). A service's own duration overrides the category default
-- (§5 item 26), which is why both columns exist and neither is derived here.

CREATE TABLE categories (
    category_id               smallint GENERATED ALWAYS AS IDENTITY,
    name                      text     NOT NULL,
    default_duration_minutes integer NOT NULL,

    CONSTRAINT pk_categories PRIMARY KEY (category_id),
    CONSTRAINT uq_categories_name UNIQUE (name)
);

CREATE TABLE services (
    service_id                 bigint GENERATED ALWAYS AS IDENTITY,
    category_id                smallint NOT NULL,
    name                       text     NOT NULL,
    base_price                 numeric(12, 2) NOT NULL,
    estimated_duration_minutes integer,

    CONSTRAINT pk_services PRIMARY KEY (service_id),

    -- report §7.3: a category in use cannot vanish from under its services.
    CONSTRAINT fk_services_category FOREIGN KEY (category_id) REFERENCES categories (category_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE parts (
    part_id      bigint GENERATED ALWAYS AS IDENTITY,
    name         text    NOT NULL,
    colour       text,
    weight_grams integer,
    brand        text,
    model_number text,

    CONSTRAINT pk_parts PRIMARY KEY (part_id)
);

-- report §7.4: catalog search with the same fuzzy tolerance as skills, so a
-- near-spelling still finds the row.
CREATE INDEX idx_services_name_trgm
    ON services USING gin (name gin_trgm_ops);
CREATE INDEX idx_parts_name_trgm
    ON parts USING gin (name gin_trgm_ops);
