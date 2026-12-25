-- Udhaar (lend & borrow): each person you lend to or borrow from is kept as an account of
-- type 'person'. Giving money = transfer from your account to theirs (their balance goes up:
-- they owe you); getting money = transfer from theirs to yours. Totals and balances stay right.
ALTER TABLE accounts MODIFY type ENUM('cash','bank','credit_card','wallet','upi','other','person') NOT NULL DEFAULT 'cash';
