-- 006_assets.sql
-- The asset supertype and its two subtypes (report §3.12 rows 10-12, §3.2,
-- §7.3). Household jobs use the same request model as vehicles, so both
-- subtypes hang off `assets` and a request points at the supertype.

CREATE TABLE assets (
    asset_id          bigint GENERATED ALWAYS AS IDENTITY,
    owner_customer_id bigint NOT NULL,
    brand             text,
    model             text,
    description       text,

    CONSTRAINT pk_assets PRIMARY KEY (asset_id),

    -- report §7.3: an asset is referenced by finished jobs and their reports,
    -- so it cannot vanish with its owner account.
    CONSTRAINT fk_assets_owner_customer FOREIGN KEY (owner_customer_id) REFERENCES customers (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE vehicles (
    asset_id     bigint  NOT NULL,
    plate_number text    NOT NULL,
    make         text,
    model        text,
    year         integer,
    fuel_type    text,
    mileage      integer,

    CONSTRAINT pk_vehicles PRIMARY KEY (asset_id),

    -- The licence plate is the vehicle's own candidate key (report §3.2, §3.12
    -- row 11).
    CONSTRAINT uq_vehicles_plate_number UNIQUE (plate_number),

    -- report §7.3: subtype rows share the parent's key and go with it.
    CONSTRAINT fk_vehicles_asset FOREIGN KEY (asset_id) REFERENCES assets (asset_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE household_assets (
    asset_id       bigint NOT NULL,
    appliance_type text   NOT NULL,
    serial_number  text,

    CONSTRAINT pk_household_assets PRIMARY KEY (asset_id),

    CONSTRAINT uq_household_assets_serial_number UNIQUE (serial_number),

    CONSTRAINT fk_household_assets_asset FOREIGN KEY (asset_id) REFERENCES assets (asset_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);
