-- 010_requests.sql
-- Service requests and their status history (report §3.12 rows 18-19, §3.4,
-- §7.1 C10-C11, §7.3, §7.4, §5 items 3, 15, 17).
--
-- A direct booking (`slot_id` set, `request_type = 'direct'`) is the one-to-one
-- link C10 enforces; a posted request leaves it null. The booked state of a slot
-- is derived from this row, never stored on the slot (§5 item 15).
--
-- Delete rules for the pairs report §7.3 does not name (D-085): `customer_id`
-- falls under §7.3's transactional -> users RESTRICT; `asset_id` RESTRICT (an
-- asset with job history cannot vanish, cf. `assets` owner RESTRICT in 006);
-- `service_id` RESTRICT (a service with requests is catalog history, cf. the
-- category RESTRICT in 007); `slot_id` RESTRICT (a booked slot is held by its
-- request); `request_events.actor_user_id` SET NULL (status history survives,
-- and the column is nullable precisely so the actor may go, cf. `audit_logs`).

CREATE TABLE service_requests (
    service_request_id   bigint GENERATED ALWAYS AS IDENTITY,
    customer_id          bigint        NOT NULL,
    asset_id             bigint,
    service_id           bigint        NOT NULL,
    slot_id              bigint,
    status               text          NOT NULL DEFAULT 'open',
    request_type         text          NOT NULL,
    priority_level       text          NOT NULL DEFAULT 'normal',
    location_governorate text,
    location_district    text,
    location_city        text,
    location_street      text,
    budget               numeric(12, 2),
    created_at           timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT pk_service_requests PRIMARY KEY (service_request_id),

    -- C10: one request per slot, which is what keeps `Is_Booked` derived.
    CONSTRAINT uq_service_requests_slot_id UNIQUE (slot_id),

    -- C11: the three domains of report §3.12.2.
    CONSTRAINT ck_service_requests_status
        CHECK (status IN ('open', 'assigned', 'in_progress', 'completed', 'cancelled')),
    CONSTRAINT ck_service_requests_request_type
        CHECK (request_type IN ('posted', 'direct')),
    CONSTRAINT ck_service_requests_priority_level
        CHECK (priority_level IN ('low', 'normal', 'urgent')),

    CONSTRAINT fk_service_requests_customer FOREIGN KEY (customer_id) REFERENCES customers (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_service_requests_asset FOREIGN KEY (asset_id) REFERENCES assets (asset_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_service_requests_service FOREIGN KEY (service_id) REFERENCES services (service_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_service_requests_slot FOREIGN KEY (slot_id) REFERENCES technician_slots (slot_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE request_events (
    event_id       bigint GENERATED ALWAYS AS IDENTITY,
    request_id     bigint        NOT NULL,
    status         text          NOT NULL,
    happened_at    timestamptz   NOT NULL DEFAULT now(),
    actor_user_id  bigint,

    CONSTRAINT pk_request_events PRIMARY KEY (event_id),

    -- An event records a request status, so it takes the same domain (§3.12.2).
    CONSTRAINT ck_request_events_status
        CHECK (status IN ('open', 'assigned', 'in_progress', 'completed', 'cancelled')),

    -- report §7.3: status events are children of the request.
    CONSTRAINT fk_request_events_request FOREIGN KEY (request_id) REFERENCES service_requests (service_request_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_request_events_actor FOREIGN KEY (actor_user_id) REFERENCES users (user_id)
        ON DELETE SET NULL ON UPDATE CASCADE
);

-- report §7.4: the customer job list, and status/month report filters.
CREATE INDEX idx_service_requests_customer_id_status
    ON service_requests (customer_id, status);
CREATE INDEX idx_service_requests_status_created_at
    ON service_requests (status, created_at);
