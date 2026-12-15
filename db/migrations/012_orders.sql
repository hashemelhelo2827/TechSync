-- 012_orders.sql
-- One company's order and its lines (report §3.12 rows 21-22, §3.5, §7.1
-- C14-C17, §7.3, §7.4, §5 items 18, 24, 27).
--
-- Delete rules for the pairs report §7.3 does not name (D-085): both
-- `orders` foreign keys RESTRICT — an order is sales history, and the seller
-- of record cannot disappear from under it (cf. §7.3's
-- `order_items.part_id` rationale). The composite FK from `order_items` to
-- `company_parts` is RESTRICT on the same reasoning: a listing that has sold
-- is history, which is also what makes D-082's CASCADE on `company_parts`
-- safe (a sold part's listing cannot be deleted through the back door).
-- The composite FK to `orders` is CASCADE with the single-column rule
-- (§7.3: lines belong to their order).

CREATE TABLE orders (
    order_id           bigint GENERATED ALWAYS AS IDENTITY,
    company_id         bigint         NOT NULL,
    placed_by_user_id  bigint         NOT NULL,
    total_price        numeric(12, 2) NOT NULL DEFAULT 0,
    status             text           NOT NULL DEFAULT 'placed',
    location_governorate text,
    location_district    text,
    location_city        text,
    location_street      text,
    order_date         timestamptz    NOT NULL DEFAULT now(),

    CONSTRAINT pk_orders PRIMARY KEY (order_id),

    -- C14: the target of the `order_items` composite foreign key.
    CONSTRAINT uq_orders_order_id_company_id UNIQUE (order_id, company_id),

    -- C15.
    CONSTRAINT ck_orders_total_price CHECK (total_price >= 0),

    CONSTRAINT ck_orders_status
        CHECK (status IN ('placed', 'shipped', 'delivered', 'cancelled')),

    CONSTRAINT fk_orders_company FOREIGN KEY (company_id) REFERENCES companies (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_orders_placed_by FOREIGN KEY (placed_by_user_id) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE order_items (
    order_id           bigint         NOT NULL,
    part_id            bigint         NOT NULL,
    company_id         bigint         NOT NULL,
    qty                integer        NOT NULL,
    unit_price_at_order numeric(12, 2) NOT NULL,

    -- C16: the line is identified by (order, part); the two composite FKs pin
    -- the line to the order's own company and to that company's listing.
    CONSTRAINT pk_order_items PRIMARY KEY (order_id, part_id),

    -- C17.
    CONSTRAINT ck_order_items_qty_and_price
        CHECK (qty > 0 AND unit_price_at_order >= 0),

    CONSTRAINT fk_order_items_order_company
        FOREIGN KEY (order_id, company_id) REFERENCES orders (order_id, company_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_order_items_part FOREIGN KEY (part_id) REFERENCES parts (part_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_order_items_company_part
        FOREIGN KEY (company_id, part_id) REFERENCES company_parts (company_id, part_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

-- report §7.4: the company order queue, buyer history, and parts-sold reports.
CREATE INDEX idx_orders_company_id_status
    ON orders (company_id, status);
CREATE INDEX idx_orders_placed_by_user_id
    ON orders (placed_by_user_id);
CREATE INDEX idx_order_items_part_id
    ON order_items (part_id);
