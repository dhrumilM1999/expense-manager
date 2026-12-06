-- Sub-accounts: accounts that share the same bank_group (e.g. "2801") are pockets of one real
-- bank account. Each keeps its own balance; the app shows the group total on top.
ALTER TABLE accounts ADD COLUMN bank_group VARCHAR(60) NULL DEFAULT NULL AFTER type;
