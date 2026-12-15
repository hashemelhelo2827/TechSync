-- 018_triggers.sql
-- Triggers T1-T7 (report §7.2). Rule violations RAISE with ERRCODE '23514'
-- (check_violation), which the API maps to a 422; the services pre-check the
-- same rules so the client gets a field-named message, and these triggers are
-- the backstop that keeps the values honest for any other caller.

-- ---------------------------------------------------------------------------
-- T1: trg_order_total — orders.total_price is the sum of its lines (§5 item 18).
CREATE OR REPLACE FUNCTION fn_order_total() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    affected bigint;
BEGIN
    affected := coalesce(NEW.order_id, OLD.order_id);

    UPDATE orders o
    SET total_price = coalesce((
        SELECT sum(qty * unit_price_at_order)
        FROM order_items
        WHERE order_id = affected
    ), 0)
    WHERE o.order_id = affected;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_order_total
    AFTER INSERT OR UPDATE OR DELETE ON order_items
    FOR EACH ROW EXECUTE FUNCTION fn_order_total();

-- ---------------------------------------------------------------------------
-- T2: trg_payment_amount — a service payment equals the accepted bid, an
-- order payment equals the order total (§5 item 17). The amount stays the
-- full price even when a reward discount applies (D-075).
CREATE OR REPLACE FUNCTION fn_payment_amount() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    expected numeric(12, 2);
BEGIN
    IF NEW.service_request_id IS NOT NULL THEN
        SELECT proposed_price INTO expected
        FROM bids
        WHERE request_id = NEW.service_request_id AND status = 'accepted';

        IF expected IS NULL THEN
            RAISE EXCEPTION 'a service payment needs an accepted bid'
                USING ERRCODE = '23514';
        END IF;
    ELSIF NEW.order_id IS NOT NULL THEN
        SELECT total_price INTO expected
        FROM orders
        WHERE order_id = NEW.order_id;

        IF expected IS NULL THEN
            RAISE EXCEPTION 'no order with id %', NEW.order_id
                USING ERRCODE = '23514';
        END IF;
    END IF;

    IF NEW.amount <> expected THEN
        RAISE EXCEPTION 'payment amount % does not match its accepted bid or order total %',
            NEW.amount, expected
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_payment_amount
    BEFORE INSERT OR UPDATE ON payments
    FOR EACH ROW EXECUTE FUNCTION fn_payment_amount();

-- ---------------------------------------------------------------------------
-- T3: trg_order_buyer — only customer and technician accounts buy (§5 item 24).
CREATE OR REPLACE FUNCTION fn_order_buyer() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    buyer_type text;
BEGIN
    SELECT user_type INTO buyer_type FROM users WHERE user_id = NEW.placed_by_user_id;

    IF buyer_type IS NULL OR buyer_type NOT IN ('customer', 'technician') THEN
        RAISE EXCEPTION 'only customer and technician accounts can place orders'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_order_buyer
    BEFORE INSERT OR UPDATE ON orders
    FOR EACH ROW EXECUTE FUNCTION fn_order_buyer();

-- ---------------------------------------------------------------------------
-- T4: trg_review_author — a user cannot rate themselves. Only the three
-- user-subject columns can name the reviewer; part and service subjects are
-- not accounts (§3.6).
CREATE OR REPLACE FUNCTION fn_review_author() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.reviewer_id IN (NEW.customer_id, NEW.technician_id, NEW.company_id) THEN
        RAISE EXCEPTION 'a user cannot review themselves'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_review_author
    BEFORE INSERT ON reviews
    FOR EACH ROW EXECUTE FUNCTION fn_review_author();

-- ---------------------------------------------------------------------------
-- T5: trg_message_sender — the participant named by `sender_role` must be the
-- session's initiator ('i') or receiver ('r'). The author of a message is
-- derived from the session plus the role (§3.7), so beyond C23's domain check
-- this verifies the session row the role names a participant of.
CREATE OR REPLACE FUNCTION fn_message_sender() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    sess record;
BEGIN
    SELECT initiator_id, receiver_id INTO sess
    FROM chat_sessions
    WHERE session_id = NEW.session_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'no chat session with id %', NEW.session_id
            USING ERRCODE = '23514';
    END IF;

    IF NEW.sender_role NOT IN ('i', 'r') THEN
        RAISE EXCEPTION 'sender_role must be i or r'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_message_sender
    BEFORE INSERT ON messages
    FOR EACH ROW EXECUTE FUNCTION fn_message_sender();

-- ---------------------------------------------------------------------------
-- T6: trg_message_number — the per-session sequence. The advisory lock makes
-- max+1 race-free within the transaction; the caller never picks the number.
CREATE OR REPLACE FUNCTION fn_message_number() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(NEW.session_id);

    SELECT coalesce(max(message_id), 0) + 1 INTO NEW.message_id
    FROM messages
    WHERE session_id = NEW.session_id;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_message_number
    BEFORE INSERT ON messages
    FOR EACH ROW EXECUTE FUNCTION fn_message_number();

-- ---------------------------------------------------------------------------
-- T7: trg_ledger_append_only — corrections are new rows (C30 raises for the
-- owner too; the C30 RULEs turn plain UPDATE/DELETE into no-ops first, so
-- this is the guard for every other path).
CREATE OR REPLACE FUNCTION fn_ledger_append_only() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'points_ledger is append-only; corrections are new rows'
        USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER trg_ledger_append_only
    BEFORE UPDATE OR DELETE ON points_ledger
    FOR EACH ROW EXECUTE FUNCTION fn_ledger_append_only();
