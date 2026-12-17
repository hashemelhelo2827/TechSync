-- 009_scheduling.sql
-- Technician availability slots (report §3.12 row 17, §3.4, §7.1 C07-C09,
-- §7.3, §7.4, §5 item 15). `slot_id` is the surrogate key the documented
-- model lacked (report §3.12 "Surrogate keys"): it lets
-- `service_requests.slot_id` be a single-column UNIQUE FK, while the natural
-- key (technician_id, start_time) stays enforced beside it. Booked state is
-- derived from the occupying request, never stored (§5 item 15);
-- `is_blocked` is the technician marking time off, which is a different thing.

CREATE TABLE technician_slots (
    slot_id       bigint GENERATED ALWAYS AS IDENTITY,
    technician_id bigint        NOT NULL,
    start_time    timestamptz   NOT NULL,
    end_time      timestamptz   NOT NULL,
    is_blocked    boolean       NOT NULL DEFAULT false,

    CONSTRAINT pk_technician_slots PRIMARY KEY (slot_id),

    -- C07: a slot must end after it starts.
    CONSTRAINT ck_technician_slots_end_after_start
        CHECK (end_time > start_time),

    -- C08: the documented partial key — one slot per technician per start.
    CONSTRAINT uq_technician_slots_technician_id_start_time
        UNIQUE (technician_id, start_time),

    -- C09: two slots of the same technician cannot overlap. Needs the
    -- `btree_gist` extension from 001; without it this migration fails loudly
    -- rather than silently dropping overlap protection (report §7.5).
    CONSTRAINT ex_technician_slots_no_overlap
        EXCLUDE USING gist (
            technician_id WITH =,
            tstzrange(start_time, end_time) WITH &&
        ),

    -- report §7.3: slots are pure child rows of the technician.
    CONSTRAINT fk_technician_slots_technician FOREIGN KEY (technician_id) REFERENCES technicians (user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- report §7.4: availability search across technicians.
CREATE INDEX idx_technician_slots_start_time
    ON technician_slots (start_time);
