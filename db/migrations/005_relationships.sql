-- 005_relationships.sql
-- The two account-to-account relationships (report §3.12 rows 8-9, §7.1 C28,
-- §3.12.2 domain for `staff_manages_user.action`, §5 items 4, 9).
--
-- Delete rules for the pairs report §7.3 does not name (D-082):
--   family_links        -> customers  CASCADE: a link is a pure child of the
--                          customer pair; it has no meaning, and no history,
--                          without either customer (cf. §7.3 subtype rows).
--   staff_manages_user  -> staff      RESTRICT: the row is a management-history
--     and -> users                    record (who verified / deactivated whom,
--                          and when), closer to `audit_logs` than to a subtype
--                          child. The staff account and the managed account
--                          are disabled with `is_active`, never deleted, so
--                          the history survives (§7.3 principle).

CREATE TABLE family_links (
    customer_a_id bigint NOT NULL,
    customer_b_id bigint NOT NULL,

    CONSTRAINT pk_family_links PRIMARY KEY (customer_a_id, customer_b_id),

    -- C28: canonical pair order, so the same pair cannot be stored twice.
    CONSTRAINT ck_family_links_pair_order
        CHECK (customer_a_id < customer_b_id),

    CONSTRAINT fk_family_links_customer_a FOREIGN KEY (customer_a_id) REFERENCES customers (user_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_family_links_customer_b FOREIGN KEY (customer_b_id) REFERENCES customers (user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE staff_manages_user (
    staff_id   bigint        NOT NULL,
    user_id    bigint        NOT NULL,
    action     text          NOT NULL,
    changed_at timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT pk_staff_manages_user PRIMARY KEY (staff_id, user_id, changed_at),

    -- report §3.12.2: the closed set of management actions.
    CONSTRAINT ck_staff_manages_user_action
        CHECK (action IN ('verified', 'unverified', 'deactivated', 'reactivated')),

    CONSTRAINT fk_staff_manages_user_staff FOREIGN KEY (staff_id) REFERENCES staff (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_staff_manages_user_user FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);
