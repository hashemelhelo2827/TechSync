-- 016_operations.sql
-- Support, disputes, audit and notifications (report §3.12 rows 37-40, §3.9,
-- §7.1 C29, §7.3, §7.4, §5 item 21).
--
-- Delete rules for the pairs report §7.3 does not name (D-085):
-- `support_tickets.author_user_id`, both `disputes` subjects and
-- `disputes.raised_by` RESTRICT (tickets and disputes are evidence of contact
-- and of money in question). `support_tickets.assigned_staff_id` is SET NULL:
-- assignment is current operational state, not history, and the column is
-- nullable so a ticket returns to the queue when its handler goes.
-- `audit_logs.actor_user_id` SET NULL and `notifications.user_id` CASCADE are
-- named in §7.3.

CREATE TABLE support_tickets (
    ticket_id          bigint GENERATED ALWAYS AS IDENTITY,
    author_user_id     bigint        NOT NULL,
    assigned_staff_id  bigint,
    ticket_kind        text          NOT NULL,
    subject            text          NOT NULL,
    body               text          NOT NULL,
    status             text          NOT NULL DEFAULT 'open',
    is_escalated       boolean       NOT NULL DEFAULT false,
    created_at         timestamptz   NOT NULL DEFAULT now(),
    closed_at          timestamptz,

    CONSTRAINT pk_support_tickets PRIMARY KEY (ticket_id),

    CONSTRAINT ck_support_tickets_kind
        CHECK (ticket_kind IN ('support', 'complaint')),
    CONSTRAINT ck_support_tickets_status
        CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),

    CONSTRAINT fk_support_tickets_author FOREIGN KEY (author_user_id) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_support_tickets_assigned_staff FOREIGN KEY (assigned_staff_id) REFERENCES staff (user_id)
        ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE disputes (
    dispute_id bigint GENERATED ALWAYS AS IDENTITY,
    payment_id bigint,
    request_id bigint,
    raised_by  bigint        NOT NULL,
    status     text          NOT NULL DEFAULT 'open',
    resolution text,
    resolved_at timestamptz,

    CONSTRAINT pk_disputes PRIMARY KEY (dispute_id),

    -- C29: a dispute concerns money, a job, or both.
    CONSTRAINT ck_disputes_concerns_something
        CHECK (num_nonnulls(payment_id, request_id) >= 1),

    CONSTRAINT ck_disputes_status
        CHECK (status IN ('open', 'investigating', 'resolved', 'rejected')),

    CONSTRAINT fk_disputes_payment FOREIGN KEY (payment_id) REFERENCES payments (payment_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_disputes_request FOREIGN KEY (request_id) REFERENCES service_requests (service_request_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_disputes_raised_by FOREIGN KEY (raised_by) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE audit_logs (
    log_id        bigint GENERATED ALWAYS AS IDENTITY,
    actor_user_id bigint,
    action        text          NOT NULL,
    entity_name   text          NOT NULL,
    entity_id     bigint,
    before        jsonb,
    after         jsonb,
    created_at    timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT pk_audit_logs PRIMARY KEY (log_id),

    -- report §7.3: the log survives even if the actor row is replaced.
    CONSTRAINT fk_audit_logs_actor FOREIGN KEY (actor_user_id) REFERENCES users (user_id)
        ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE notifications (
    notification_id bigint GENERATED ALWAYS AS IDENTITY,
    user_id         bigint        NOT NULL,
    kind            text          NOT NULL,
    payload         jsonb         NOT NULL DEFAULT '{}',
    is_read         boolean       NOT NULL DEFAULT false,
    created_at      timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT pk_notifications PRIMARY KEY (notification_id),

    -- report §7.3: a notification has no meaning without its recipient.
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- report §7.4: the unread badge in the header.
CREATE INDEX idx_notifications_user_id_is_read
    ON notifications (user_id, is_read);
