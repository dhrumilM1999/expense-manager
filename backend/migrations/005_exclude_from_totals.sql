-- Accounts whose entries stay out of income / expense totals (e.g. a "Bonus" pocket for cashback,
-- interest and dividends). Their balance still counts in the bank total.
ALTER TABLE accounts ADD COLUMN exclude_from_totals TINYINT(1) NOT NULL DEFAULT 0 AFTER bank_group;
