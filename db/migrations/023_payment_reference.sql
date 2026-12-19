-- 023_payment_reference.sql
-- Add reference_number column to payments for manual bank-transfer / mobile-wallet
-- verification by Staff/Admin before escrow is held (report §3.12 row 23; D-116).

ALTER TABLE payments
    ADD COLUMN reference_number text NULL;
