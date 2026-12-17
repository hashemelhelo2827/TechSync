-- 013_money.sql
-- Escrow payments and technician invoices (report §3.12 rows 23-24, §3.5,
-- §7.1 C18-C20 and C25, §7.3, §7.4, §5 items 1, 2, 17).
--
-- Every foreign key here RESTRICTs: §7.3 reserves CASCADE for pure child rows,
-- and money is never deleted as a side effect. `invoices.request_id` is the
-- pair §7.3 does not name (D-085); an invoice is billing history for a job,
-- so it RESTRICTs like the payment that settles the same job.

CREATE TABLE payments (
    payment_id         bigint GENERATED ALWAYS AS IDENTITY,
    order_id           bigint,
    service_request_id bigint,
    payer_user_id      bigint         NOT NULL,
    payee_technician_id bigint,
    payee_company_id   bigint,
    amount             numeric(12, 2) NOT NULL,
    method             text           NOT NULL,
    status             text           NOT NULL,
    created_at         timestamptz    NOT NULL DEFAULT now(),

    CONSTRAINT pk_payments PRIMARY KEY (payment_id),

    -- C18: a payment settles exactly one order or one request.
    CONSTRAINT ck_payments_one_subject
        CHECK (num_nonnulls(order_id, service_request_id) = 1),

    -- C19: the payee always matches the subject.
    CONSTRAINT ck_payments_payee_matches_subject
        CHECK ((payee_technician_id IS NOT NULL) = (service_request_id IS NOT NULL)
           AND (payee_company_id IS NOT NULL) = (order_id IS NOT NULL)),

    -- C20, plus the escrow-status domain of §3.12.2.
    CONSTRAINT ck_payments_amount_positive CHECK (amount > 0),
    CONSTRAINT ck_payments_method
        CHECK (method IN ('card', 'wallet', 'cash')),
    CONSTRAINT ck_payments_status
        CHECK (status IN ('pending', 'held', 'released', 'refunded')),

    -- report §7.3: money is never deleted as a side effect.
    CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders (order_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_payments_service_request FOREIGN KEY (service_request_id) REFERENCES service_requests (service_request_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_payments_payer FOREIGN KEY (payer_user_id) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_payments_payee_technician FOREIGN KEY (payee_technician_id) REFERENCES technicians (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_payments_payee_company FOREIGN KEY (payee_company_id) REFERENCES companies (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE invoices (
    invoice_id   bigint GENERATED ALWAYS AS IDENTITY,
    request_id   bigint         NOT NULL,
    technician_id bigint        NOT NULL,
    amount       numeric(12, 2) NOT NULL,
    status       text           NOT NULL DEFAULT 'submitted',
    submitted_at timestamptz    NOT NULL DEFAULT now(),

    CONSTRAINT pk_invoices PRIMARY KEY (invoice_id),

    -- C25: one invoice per job.
    CONSTRAINT uq_invoices_request_id UNIQUE (request_id),

    CONSTRAINT ck_invoices_status
        CHECK (status IN ('submitted', 'approved', 'paid', 'rejected')),

    CONSTRAINT fk_invoices_request FOREIGN KEY (request_id) REFERENCES service_requests (service_request_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_invoices_technician FOREIGN KEY (technician_id) REFERENCES technicians (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

-- report §7.4: escrow lookups by subject and by payer, and the revenue report.
CREATE INDEX idx_payments_order_id
    ON payments (order_id);
CREATE INDEX idx_payments_service_request_id
    ON payments (service_request_id);
CREATE INDEX idx_payments_payer_user_id_status
    ON payments (payer_user_id, status);
CREATE INDEX idx_payments_status_created_at
    ON payments (status, created_at);
