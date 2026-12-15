-- 011_bids.sql
-- Technician bids on a posted request (report §3.12 row 20, §3.4, §7.1
-- C12-C13, §7.3, §7.4).
--
-- C13 is a partial unique index, not a table constraint: it belongs beside the
-- table, and needs no trigger (report §7.1). `technician_id` is RESTRICT
-- (D-085): bids are transactional history under §7.3's rule, pointed at
-- `technicians` rather than `users` because only technicians bid (§3.10).

CREATE TABLE bids (
    bid_id            bigint GENERATED ALWAYS AS IDENTITY,
    request_id        bigint         NOT NULL,
    technician_id     bigint         NOT NULL,
    estimated_minutes integer        NOT NULL,
    status            text           NOT NULL DEFAULT 'pending',
    bid_type          text           NOT NULL,
    proposed_price    numeric(12, 2) NOT NULL,

    CONSTRAINT pk_bids PRIMARY KEY (bid_id),

    -- C12: a bid without a positive price or duration cannot be compared.
    CONSTRAINT ck_bids_price_and_minutes
        CHECK (proposed_price > 0 AND estimated_minutes > 0),

    CONSTRAINT ck_bids_status
        CHECK (status IN ('pending', 'accepted', 'rejected')),
    CONSTRAINT ck_bids_bid_type
        CHECK (bid_type IN ('fixed', 'hourly')),

    -- report §7.3: bids are children of the request.
    CONSTRAINT fk_bids_request FOREIGN KEY (request_id) REFERENCES service_requests (service_request_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_bids_technician FOREIGN KEY (technician_id) REFERENCES technicians (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

-- C13: at most one winner per request.
CREATE UNIQUE INDEX uq_bids_one_accepted_per_request
    ON bids (request_id) WHERE status = 'accepted';

-- report §7.4: bid lists and the technician dashboard.
CREATE INDEX idx_bids_technician_id_status
    ON bids (technician_id, status);
