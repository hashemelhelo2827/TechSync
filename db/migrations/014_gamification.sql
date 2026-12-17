-- 014_gamification.sql
-- Badges, points, tiers, challenges and rewards (report §3.12 rows 28-36,
-- §3.8, §7.1 C26, C27, C30-C32, §7.3, §7.4, §5 items 19, 20, 28).
--
-- Creation order inside the file is the dependency order: `badges` (self-
-- referencing), `point_rules`, `tiers`, `challenges`, then the rows keyed by
-- `users`, then `rewards`, and `redemptions` last because it references
-- `payments` (013).
--
-- Delete rules for the pairs report §7.3 does not name (D-085) are all
-- RESTRICT: every one of these rows is award or spending history, or the
-- definition a held award points at. `points_ledger.user_id` and
-- `redemptions.payment_id` are named in §7.3 and take the same rule.
-- C30's RULEs make ledger UPDATE/DELETE no-ops; trigger T7 (018) raises for
-- the owner as well, so the append-only rule is never merely a convention.

CREATE TABLE badges (
    badge_id              bigint GENERATED ALWAYS AS IDENTITY,
    name                  text    NOT NULL,
    icon_url              text    NOT NULL,
    criteria              text    NOT NULL,
    category              text,
    metric                text,
    threshold             integer,
    points_value          integer NOT NULL DEFAULT 0,
    prerequisite_badge_id bigint,
    tier_label            text,

    CONSTRAINT pk_badges PRIMARY KEY (badge_id),

    -- C26: the three candidate keys of the documented model.
    CONSTRAINT uq_badges_name UNIQUE (name),
    CONSTRAINT uq_badges_icon_url UNIQUE (icon_url),
    CONSTRAINT uq_badges_criteria UNIQUE (criteria),

    -- §3.12.2 domains; nullable columns pass the CHECK while unset.
    CONSTRAINT ck_badges_category
        CHECK (category IN ('customer', 'technician', 'company')),
    CONSTRAINT ck_badges_metric
        CHECK (metric IN ('first_completion', 'jobs_completed', 'reviews_written',
                          'assets_serviced', 'jobs_paid', 'lifetime_points', 'verified',
                          'on_time_percent', 'service_categories', 'five_star_streak',
                          'dispatch_24h_percent', 'active_listings', 'orders_fulfilled',
                          'partner_rating')),
    CONSTRAINT ck_badges_tier_label
        CHECK (tier_label IN ('Bronze', 'Silver', 'Gold', 'Royal')),

    CONSTRAINT fk_badges_prerequisite FOREIGN KEY (prerequisite_badge_id) REFERENCES badges (badge_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE point_rules (
    rule_id         smallint GENERATED ALWAYS AS IDENTITY,
    action          text    NOT NULL,
    base_points     integer NOT NULL,
    daily_cap       integer,
    applies_to_role text,
    is_penalty      boolean NOT NULL DEFAULT false,

    CONSTRAINT pk_point_rules PRIMARY KEY (rule_id),
    CONSTRAINT uq_point_rules_action UNIQUE (action)
);

CREATE TABLE tiers (
    tier_name          text    PRIMARY KEY,
    min_lifetime_points integer NOT NULL,
    privileges         jsonb   NOT NULL DEFAULT '{}',

    CONSTRAINT uq_tiers_min_lifetime_points UNIQUE (min_lifetime_points)
);

CREATE TABLE challenges (
    challenge_id   bigint GENERATED ALWAYS AS IDENTITY,
    title          text        NOT NULL,
    metric         text        NOT NULL,
    target_value   integer     NOT NULL,
    reward_points  integer     NOT NULL,
    starts_at      timestamptz NOT NULL,
    ends_at        timestamptz NOT NULL,

    CONSTRAINT pk_challenges PRIMARY KEY (challenge_id),

    CONSTRAINT ck_challenges_metric
        CHECK (metric IN ('jobs_completed', 'reviews_written',
                          'orders_delivered', 'orders_fulfilled'))
);

CREATE TABLE user_badges (
    user_id        bigint NOT NULL,
    badge_id       bigint NOT NULL,
    earned_date    date   NOT NULL DEFAULT current_date,
    points_awarded integer NOT NULL DEFAULT 0,
    source_type    text,
    source_id      bigint,

    -- C27: a badge is awarded to a user at most once.
    CONSTRAINT pk_user_badges PRIMARY KEY (user_id, badge_id),

    CONSTRAINT fk_user_badges_user FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_user_badges_badge FOREIGN KEY (badge_id) REFERENCES badges (badge_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE points_ledger (
    ledger_id   bigint GENERATED ALWAYS AS IDENTITY,
    user_id     bigint        NOT NULL,
    delta       integer       NOT NULL,
    reason      text          NOT NULL,
    rule_id     smallint,
    source_type text,
    source_id   bigint,
    created_at  timestamptz   NOT NULL DEFAULT now(),
    expires_at  timestamptz,

    CONSTRAINT pk_points_ledger PRIMARY KEY (ledger_id),

    -- §3.12.2: the row behind the entry names its table (D-075).
    CONSTRAINT ck_points_ledger_source_type
        CHECK (source_type IN ('user_badges', 'user_challenges', 'redemptions')),

    -- report §7.3: the ledger is the source of every balance and tier.
    CONSTRAINT fk_points_ledger_user FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_points_ledger_rule FOREIGN KEY (rule_id) REFERENCES point_rules (rule_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

-- C30: append-only at the rewrite level. T7 (018) also raises, so `UPDATE` and
-- `DELETE` are refused even where a rule could be bypassed.
CREATE RULE points_ledger_no_update AS
    ON UPDATE TO points_ledger DO INSTEAD NOTHING;
CREATE RULE points_ledger_no_delete AS
    ON DELETE TO points_ledger DO INSTEAD NOTHING;

CREATE TABLE user_challenges (
    user_id       bigint        NOT NULL,
    challenge_id  bigint        NOT NULL,
    progress      integer       NOT NULL DEFAULT 0,
    joined_at     timestamptz   NOT NULL DEFAULT now(),
    completed_at  timestamptz,

    CONSTRAINT pk_user_challenges PRIMARY KEY (user_id, challenge_id),

    CONSTRAINT fk_user_challenges_user FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_user_challenges_challenge FOREIGN KEY (challenge_id) REFERENCES challenges (challenge_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE rewards (
    reward_id    bigint GENERATED ALWAYS AS IDENTITY,
    name         text           NOT NULL,
    point_cost   integer        NOT NULL,
    discount_egp numeric(12, 2) NOT NULL,
    applies_to   text           NOT NULL,
    stock        integer        NOT NULL DEFAULT 0,

    CONSTRAINT pk_rewards PRIMARY KEY (reward_id),

    -- C31.
    CONSTRAINT ck_rewards_values
        CHECK (point_cost > 0 AND discount_egp > 0 AND stock >= 0),
    CONSTRAINT ck_rewards_applies_to
        CHECK (applies_to IN ('services', 'orders', 'payouts'))
);

CREATE TABLE redemptions (
    redemption_id bigint GENERATED ALWAYS AS IDENTITY,
    user_id       bigint        NOT NULL,
    reward_id     bigint        NOT NULL,
    redeemed_at   timestamptz   NOT NULL DEFAULT now(),
    status        text          NOT NULL DEFAULT 'pending',
    payment_id    bigint,

    CONSTRAINT pk_redemptions PRIMARY KEY (redemption_id),

    -- C32: one reward per account per payment (the buyer's discount and the
    -- paid company's bonus can share a payment, D-076), and a redemption is
    -- fulfilled exactly when it names the payment it was used on.
    CONSTRAINT uq_redemptions_payment_id_user_id UNIQUE (payment_id, user_id),
    CONSTRAINT ck_redemptions_fulfilled_iff_payment
        CHECK ((payment_id IS NOT NULL) = (status = 'fulfilled')),

    CONSTRAINT ck_redemptions_status
        CHECK (status IN ('pending', 'fulfilled', 'cancelled')),

    CONSTRAINT fk_redemptions_user FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_redemptions_reward FOREIGN KEY (reward_id) REFERENCES rewards (reward_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    -- report §7.3: money is never deleted; a used reward stays tied to it.
    CONSTRAINT fk_redemptions_payment FOREIGN KEY (payment_id) REFERENCES payments (payment_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
);

-- report §7.4: balance and ledger page reads.
CREATE INDEX idx_points_ledger_user_id_created_at
    ON points_ledger (user_id, created_at);
