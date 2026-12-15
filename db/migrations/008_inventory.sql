-- 008_inventory.sql
-- A company's listing of a part (report §3.12 row 16, §3.3 `Supplies`, §5
-- items 5, 13). Only relationship attributes live here (unit price, stock,
-- reorder level, listed flag); the part itself is catalog data in `parts`.
--
-- Delete rules for the pairs report §7.3 does not name (D-082): CASCADE on
-- both sides. This table is current inventory state, a pure junction child of
-- (company, part) — it is not sales history. History is protected where it
-- lives in `order_items` (012), whose FK to `parts` is RESTRICT (§7.3), so a
-- part that has ever been sold cannot be deleted anyway; a never-sold part's
-- listings simply go with it, and a company's listings go with the company.

CREATE TABLE company_parts (
    company_id    bigint         NOT NULL,
    part_id       bigint         NOT NULL,
    unit_price    numeric(12, 2) NOT NULL,
    stock_qty     integer        NOT NULL DEFAULT 0,
    reorder_level integer        NOT NULL DEFAULT 0,
    is_listed     boolean        NOT NULL DEFAULT true,

    CONSTRAINT pk_company_parts PRIMARY KEY (company_id, part_id),

    CONSTRAINT fk_company_parts_company FOREIGN KEY (company_id) REFERENCES companies (user_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_company_parts_part FOREIGN KEY (part_id) REFERENCES parts (part_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);
