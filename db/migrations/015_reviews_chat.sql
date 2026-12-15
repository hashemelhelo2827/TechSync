-- 015_reviews_chat.sql
-- Reviews and chat (report §3.12 rows 25-27, §3.6-§3.7, §7.1 C21-C24, §7.3,
-- §7.4, §5 item 16).
--
-- Delete rules for the pairs report §7.3 does not name (D-085): all five
-- subject FKs RESTRICT — a review is evidence about its subject, so a rated
-- customer, technician, company, part or service cannot vanish from under it.
-- The two context FKs are named SET NULL in §7.3: a review survives the loss
-- of its optional context. `reviews.reviewer_id` is transactional -> users
-- RESTRICT (§7.3).

CREATE TABLE reviews (
    review_id          bigint GENERATED ALWAYS AS IDENTITY,
    reviewer_id        bigint        NOT NULL,
    rating             smallint      NOT NULL,
    comment            text,
    review_date        timestamptz   NOT NULL DEFAULT now(),
    customer_id        bigint,
    technician_id      bigint,
    company_id         bigint,
    part_id            bigint,
    service_id         bigint,
    service_request_id bigint,
    order_id           bigint,

    CONSTRAINT pk_reviews PRIMARY KEY (review_id),

    -- C21: exactly one subject (§5 item 16).
    CONSTRAINT ck_reviews_one_subject
        CHECK (num_nonnulls(customer_id, technician_id, company_id, part_id, service_id) = 1),

    -- C22.
    CONSTRAINT ck_reviews_rating_range CHECK (rating BETWEEN 1 AND 5),

    CONSTRAINT fk_reviews_reviewer FOREIGN KEY (reviewer_id) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reviews_customer FOREIGN KEY (customer_id) REFERENCES customers (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reviews_technician FOREIGN KEY (technician_id) REFERENCES technicians (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reviews_company FOREIGN KEY (company_id) REFERENCES companies (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reviews_part FOREIGN KEY (part_id) REFERENCES parts (part_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reviews_service FOREIGN KEY (service_id) REFERENCES services (service_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    -- report §7.3: the optional context may go; the subject stays.
    CONSTRAINT fk_reviews_service_request FOREIGN KEY (service_request_id) REFERENCES service_requests (service_request_id)
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_reviews_order FOREIGN KEY (order_id) REFERENCES orders (order_id)
        ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE chat_sessions (
    session_id   bigint GENERATED ALWAYS AS IDENTITY,
    initiator_id bigint        NOT NULL,
    receiver_id  bigint        NOT NULL,
    status       text          NOT NULL DEFAULT 'open',
    created_at   timestamptz   NOT NULL DEFAULT now(),
    updated_at   timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT pk_chat_sessions PRIMARY KEY (session_id),

    -- C24: nobody starts a conversation with themselves.
    CONSTRAINT ck_chat_sessions_distinct_participants CHECK (initiator_id <> receiver_id),

    CONSTRAINT ck_chat_sessions_status
        CHECK (status IN ('open', 'closed', 'archived')),

    -- report §7.3: a conversation is evidence of contact.
    CONSTRAINT fk_chat_sessions_initiator FOREIGN KEY (initiator_id) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_chat_sessions_receiver FOREIGN KEY (receiver_id) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE messages (
    session_id   bigint,
    message_id   integer       NOT NULL,
    sender_role  character(1)  NOT NULL,
    content      text          NOT NULL,
    is_read      boolean       NOT NULL DEFAULT false,
    created_at   timestamptz   NOT NULL DEFAULT now(),
    updated_at   timestamptz   NOT NULL DEFAULT now(),

    -- C23: the per-session number is the weak entity's partial key, completed
    -- by the session it belongs to. T6 assigns the number (018).
    CONSTRAINT pk_messages PRIMARY KEY (session_id, message_id),
    CONSTRAINT ck_messages_sender_role CHECK (sender_role IN ('i', 'r')),
    CONSTRAINT ck_messages_content_nonempty CHECK (content <> ''),

    -- report §7.3: messages belong to their session.
    CONSTRAINT fk_messages_session FOREIGN KEY (session_id) REFERENCES chat_sessions (session_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- report §7.4: rating averages and the review feed.
CREATE INDEX idx_reviews_technician_id
    ON reviews (technician_id);
CREATE INDEX idx_reviews_company_id
    ON reviews (company_id);
