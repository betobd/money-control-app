-- A recurring rule is always denominated in its account's currency.
--
-- `currency` on `recurring_transactions` and `recurring_occurrences` is a
-- denormalized snapshot of the account's currency: the editor parses the typed
-- amount with the account's precision, so 13 entered against a USD account is
-- stored as 1300 minor units. Nothing enforced that the snapshot followed the
-- account, and `SQLiteRecurringTransactionRepository.updateRule` listed the
-- columns it wrote and left `currency` out. Moving a rule to an account in
-- another currency therefore reinterpreted its amount while the row kept the old
-- code: a US$13.00 subscription read back as $1.300 COP, and posting it failed,
-- because an occurrence already in the base currency captures no exchange rate
-- while the transaction it becomes requires one.
--
-- Repair, then make it unrepresentable. The amount needs no correction: it was
-- parsed with the account's currency when it was last saved, which is the
-- currency we restore. An account referenced by a rule cannot change its own
-- currency (`AccountService.update` refuses once an account has financial
-- references), so the two can only diverge through a write like the one above.
--
-- Triggers rather than CHECK constraints, because a CHECK cannot read another
-- table. A missing account leaves the subquery NULL and the comparison unknown,
-- so these guards never fire in place of the foreign key.
UPDATE `recurring_transactions`
SET `currency` = (SELECT `currency` FROM `accounts` WHERE `accounts`.`id` = `recurring_transactions`.`account_id`)
WHERE `currency` <> (SELECT `currency` FROM `accounts` WHERE `accounts`.`id` = `recurring_transactions`.`account_id`);--> statement-breakpoint
UPDATE `recurring_occurrences`
SET `currency` = (SELECT `currency` FROM `accounts` WHERE `accounts`.`id` = `recurring_occurrences`.`account_id`)
WHERE `currency` <> (SELECT `currency` FROM `accounts` WHERE `accounts`.`id` = `recurring_occurrences`.`account_id`);--> statement-breakpoint
CREATE TRIGGER `recurring_transactions_currency_insert_guard`
BEFORE INSERT ON `recurring_transactions`
WHEN NEW.`currency` <> (SELECT `currency` FROM `accounts` WHERE `id` = NEW.`account_id`)
BEGIN
	SELECT RAISE(ABORT, 'A recurring rule must be stored in its account currency.');
END;--> statement-breakpoint
CREATE TRIGGER `recurring_transactions_currency_update_guard`
BEFORE UPDATE ON `recurring_transactions`
WHEN NEW.`currency` <> (SELECT `currency` FROM `accounts` WHERE `id` = NEW.`account_id`)
BEGIN
	SELECT RAISE(ABORT, 'A recurring rule must be stored in its account currency.');
END;--> statement-breakpoint
CREATE TRIGGER `recurring_occurrences_currency_insert_guard`
BEFORE INSERT ON `recurring_occurrences`
WHEN NEW.`currency` <> (SELECT `currency` FROM `accounts` WHERE `id` = NEW.`account_id`)
BEGIN
	SELECT RAISE(ABORT, 'A recurring occurrence must be stored in its account currency.');
END;--> statement-breakpoint
CREATE TRIGGER `recurring_occurrences_currency_update_guard`
BEFORE UPDATE ON `recurring_occurrences`
WHEN NEW.`currency` <> (SELECT `currency` FROM `accounts` WHERE `id` = NEW.`account_id`)
BEGIN
	SELECT RAISE(ABORT, 'A recurring occurrence must be stored in its account currency.');
END;
