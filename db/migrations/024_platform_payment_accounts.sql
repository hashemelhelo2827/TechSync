-- 024_platform_payment_accounts.sql
-- Store TechSync's receiving bank account and mobile wallet details in the
-- database on the oldest active admin's `staff` row (D-121, keeping the
-- 40-relation contract intact). Only the oldest active admin may edit them.

ALTER TABLE staff
    ADD COLUMN IF NOT EXISTS receiving_bank_label    text,
    ADD COLUMN IF NOT EXISTS receiving_bank_account  text,
    ADD COLUMN IF NOT EXISTS receiving_wallet_label  text,
    ADD COLUMN IF NOT EXISTS receiving_wallet_number text;

-- Seed initial dummy receiving accounts on the oldest active admin if unset.
UPDATE staff
SET
    receiving_bank_label    = coalesce(receiving_bank_label, 'TechSync Bank Account (CIB Egypt)'),
    receiving_bank_account  = coalesce(receiving_bank_account, 'EG38 0010 0123 0000 0010 0045 8921 0'),
    receiving_wallet_label  = coalesce(receiving_wallet_label, 'TechSync Vodafone Cash / Wallet'),
    receiving_wallet_number = coalesce(receiving_wallet_number, '0100 912 5083')
WHERE user_id = (
    SELECT s.user_id
    FROM staff s
    JOIN users u ON u.user_id = s.user_id
    WHERE s.role = 'admin' AND u.is_active
    ORDER BY u.created_at ASC, u.user_id ASC
    LIMIT 1
);
