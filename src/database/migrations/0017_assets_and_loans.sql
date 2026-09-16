-- Assets and loans.
--
-- Adds the 'loan' account type, the two loan-payment columns on transactions, and
-- four tables: `assets` and `asset_valuations` (things the user owns, valued by
-- hand), `loan_accounts` (1:1 loan metadata, optionally linked to an asset) and
-- `loan_balance_adjustments` (non-cash changes read from a loan statement, such as
-- UVR indexation).
--
-- SQLite cannot alter a CHECK, so `accounts` is rebuilt with the create-copy-swap
-- pattern of 0012/0014, together with every table holding a foreign key to it.
-- Those CREATE statements are generated from the DDL SQLite reports for the
-- current schema, so they are exact; only the accounts type CHECK and the new
-- transactions columns differ. Existing rows are copied back unchanged and new
-- columns are NULL. See docs/decisions/0010-assets-and-loans.md.

-- 1. Back up every table that must be dropped.
CREATE TABLE `__mc17_recurring_occurrences` AS SELECT * FROM `recurring_occurrences`;--> statement-breakpoint
CREATE TABLE `__mc17_transaction_splits` AS SELECT * FROM `transaction_splits`;--> statement-breakpoint
CREATE TABLE `__mc17_credit_card_statements` AS SELECT * FROM `credit_card_statements`;--> statement-breakpoint
CREATE TABLE `__mc17_investment_valuations` AS SELECT * FROM `investment_valuations`;--> statement-breakpoint
CREATE TABLE `__mc17_investment_accounts` AS SELECT * FROM `investment_accounts`;--> statement-breakpoint
CREATE TABLE `__mc17_recurring_transactions` AS SELECT * FROM `recurring_transactions`;--> statement-breakpoint
CREATE TABLE `__mc17_transactions` AS SELECT * FROM `transactions`;--> statement-breakpoint
CREATE TABLE `__mc17_accounts` AS SELECT * FROM `accounts`;--> statement-breakpoint

-- 2. Drop dependents before parents. Refund rows self-reference their original
-- expense with ON DELETE RESTRICT, so they go first; every row is already backed up.
DROP TABLE `recurring_occurrences`;--> statement-breakpoint
DROP TABLE `transaction_splits`;--> statement-breakpoint
DROP TABLE `credit_card_statements`;--> statement-breakpoint
DROP TABLE `investment_valuations`;--> statement-breakpoint
DROP TABLE `investment_accounts`;--> statement-breakpoint
DROP TABLE `recurring_transactions`;--> statement-breakpoint
DELETE FROM `transactions` WHERE `type` = 'refund';--> statement-breakpoint
DROP TABLE `transactions`;--> statement-breakpoint
DROP TABLE `accounts`;--> statement-breakpoint

-- 3. Recreate and copy back, parents first. Indexes and triggers are recreated
-- after the data, exactly as they were.
CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`currency` text DEFAULT 'COP' NOT NULL,
	`opening_balance` integer DEFAULT 0 NOT NULL,
	`credit_limit` integer,
	`statement_closing_day` integer,
	`payment_due_day` integer,
	`is_archived` integer DEFAULT false NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `accounts_name_not_empty` CHECK(length(trim(`name`)) > 0),
	CONSTRAINT `accounts_currency_supported` CHECK(`currency` GLOB '[A-Z][A-Z][A-Z]'),
	CONSTRAINT `accounts_type_valid` CHECK(`type` IN ('checking', 'savings', 'credit_card', 'cash', 'investment', 'loan', 'other')),
	CONSTRAINT `accounts_created_at_utc` CHECK(`created_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `accounts_updated_at_utc` CHECK(`updated_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `accounts_archived_at_utc` CHECK(`archived_at` IS NULL OR `archived_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `accounts_opening_balance_safe` CHECK(typeof(`opening_balance`) = 'integer' AND `opening_balance` BETWEEN -9007199254740991 AND 9007199254740991),
	CONSTRAINT `accounts_credit_limit_valid` CHECK(`credit_limit` IS NULL OR (typeof(`credit_limit`) = 'integer' AND `type` = 'credit_card' AND `credit_limit` >= 0 AND `credit_limit` <= 9007199254740991)),
	CONSTRAINT `accounts_statement_closing_day_valid` CHECK(`statement_closing_day` IS NULL OR (typeof(`statement_closing_day`) = 'integer' AND `type` = 'credit_card' AND `statement_closing_day` BETWEEN 1 AND 31)),
	CONSTRAINT `accounts_payment_due_day_valid` CHECK(`payment_due_day` IS NULL OR (typeof(`payment_due_day`) = 'integer' AND `type` = 'credit_card' AND `payment_due_day` BETWEEN 1 AND 31))
);--> statement-breakpoint
INSERT INTO `accounts` (`id`, `name`, `type`, `currency`, `opening_balance`, `credit_limit`, `statement_closing_day`, `payment_due_day`, `is_archived`, `archived_at`, `created_at`, `updated_at`) SELECT `id`, `name`, `type`, `currency`, `opening_balance`, `credit_limit`, `statement_closing_day`, `payment_due_day`, `is_archived`, `archived_at`, `created_at`, `updated_at` FROM `__mc17_accounts`;--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`status` text DEFAULT 'posted' NOT NULL,
	`amount` integer NOT NULL,
	`currency` text DEFAULT 'COP' NOT NULL,
	`account_id` text,
	`destination_account_id` text,
	`category_id` text,
	`original_transaction_id` text,
	`base_amount_minor` integer,
	`exchange_rate_scaled` integer,
	`exchange_rate_scale` integer,
	`exchange_rate_date` text,
	`exchange_rate_source` text,
	`base_currency_code` text,
	`exchange_rate_base_code` text,
	`exchange_rate_quote_code` text,
	`destination_amount_minor` integer,
	`destination_currency_code` text,
	`note` text,
	`transaction_date` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL, `subcategory_id` text REFERENCES `categories`(`id`) ON UPDATE restrict ON DELETE restrict CHECK(`subcategory_id` IS NULL OR `category_id` IS NOT NULL),
	`loan_account_id` text,
	`loan_principal_minor` integer,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`loan_account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`destination_account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`original_transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `transactions_type_valid` CHECK(`type` IN ('income', 'expense', 'transfer', 'refund')),
	CONSTRAINT `transactions_status_valid` CHECK(`status` IN ('posted', 'voided')),
	CONSTRAINT `transactions_amount_positive` CHECK(typeof(`amount`) = 'integer' AND `amount` > 0 AND `amount` <= 9007199254740991),
	CONSTRAINT `transactions_currency_supported` CHECK(`currency` GLOB '[A-Z][A-Z][A-Z]'),
	CONSTRAINT `transactions_date_valid` CHECK(`transaction_date` GLOB '????-??-??' AND date(`transaction_date`) = `transaction_date`),
	CONSTRAINT `transactions_created_at_utc` CHECK(`created_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `transactions_updated_at_utc` CHECK(`updated_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `transactions_shape_valid` CHECK((
		(`type` IN ('income', 'expense') AND `account_id` IS NOT NULL AND `destination_account_id` IS NULL AND `category_id` IS NOT NULL AND `original_transaction_id` IS NULL)
		OR
		(`type` = 'transfer' AND `account_id` IS NOT NULL AND `destination_account_id` IS NOT NULL AND `account_id` <> `destination_account_id` AND `category_id` IS NULL AND `original_transaction_id` IS NULL)
		OR
		(`type` = 'refund' AND `account_id` IS NOT NULL AND `destination_account_id` IS NULL AND `category_id` IS NULL AND `original_transaction_id` IS NOT NULL AND `original_transaction_id` <> `id`)
	)),
	CONSTRAINT `transactions_base_amount_valid` CHECK((
		(`type` = 'transfer' AND `base_amount_minor` IS NULL)
		OR
		(`type` <> 'transfer' AND (`base_amount_minor` IS NULL OR (typeof(`base_amount_minor`) = 'integer' AND `base_amount_minor` > 0 AND `base_amount_minor` <= 9007199254740991)))
	)),
	CONSTRAINT `transactions_destination_leg_valid` CHECK((
		(`type` = 'transfer' AND (`destination_amount_minor` IS NULL OR (typeof(`destination_amount_minor`) = 'integer' AND `destination_amount_minor` > 0 AND `destination_amount_minor` <= 9007199254740991)) AND (`destination_currency_code` IS NULL OR `destination_currency_code` GLOB '[A-Z][A-Z][A-Z]'))
		OR
		(`type` <> 'transfer' AND `destination_amount_minor` IS NULL AND `destination_currency_code` IS NULL)
	)),
	CONSTRAINT `transactions_base_currency_valid` CHECK(`base_currency_code` IS NULL OR `base_currency_code` GLOB '[A-Z][A-Z][A-Z]'),
	-- The IS NOT NULL guards come before the GLOBs on purpose. A CHECK rejects only
	-- a FALSE result, never a NULL one, and `NULL GLOB '...'` is NULL: without them
	-- a rate with no pair would evaluate to NULL and be silently accepted.
	CONSTRAINT `transactions_rate_pair_valid` CHECK((
		(`exchange_rate_scaled` IS NULL AND `exchange_rate_base_code` IS NULL AND `exchange_rate_quote_code` IS NULL)
		OR (`exchange_rate_scaled` IS NOT NULL AND `exchange_rate_base_code` IS NOT NULL AND `exchange_rate_quote_code` IS NOT NULL AND `exchange_rate_base_code` GLOB '[A-Z][A-Z][A-Z]' AND `exchange_rate_quote_code` GLOB '[A-Z][A-Z][A-Z]' AND `exchange_rate_base_code` <> `exchange_rate_quote_code`)
	)),
	CONSTRAINT `transactions_foreign_snapshot_present` CHECK((
		(`type` = 'transfer' AND `base_currency_code` IS NULL)
		OR (`type` <> 'transfer' AND `base_currency_code` IS NOT NULL AND (
			`currency` = `base_currency_code`
			OR (`base_amount_minor` IS NOT NULL AND typeof(`exchange_rate_scaled`) = 'integer' AND `exchange_rate_scaled` > 0 AND typeof(`exchange_rate_scale`) = 'integer' AND `exchange_rate_scale` > 0 AND `exchange_rate_date` IS NOT NULL)
		))
	)),
	CONSTRAINT `transactions_transfer_rate_present` CHECK((
		`type` <> 'transfer'
		OR coalesce(`destination_currency_code`, `currency`) = `currency`
		OR (typeof(`exchange_rate_scaled`) = 'integer' AND `exchange_rate_scaled` > 0 AND typeof(`exchange_rate_scale`) = 'integer' AND `exchange_rate_scale` > 0 AND `exchange_rate_date` IS NOT NULL)
	)),
	CONSTRAINT `transactions_rate_columns_valid` CHECK((
		(`exchange_rate_scaled` IS NULL OR (typeof(`exchange_rate_scaled`) = 'integer' AND `exchange_rate_scaled` > 0 AND `exchange_rate_scaled` <= 9007199254740991))
		AND (`exchange_rate_scale` IS NULL OR (typeof(`exchange_rate_scale`) = 'integer' AND `exchange_rate_scale` > 0 AND `exchange_rate_scale` <= 9007199254740991))
		AND (`exchange_rate_date` IS NULL OR (`exchange_rate_date` GLOB '????-??-??' AND date(`exchange_rate_date`) = `exchange_rate_date`))
		AND (`exchange_rate_source` IS NULL OR `exchange_rate_source` IN ('frankfurter', 'manual', 'transfer_effective', 'frankfurter_prefill'))
	)),
	-- A loan payment (cuota) is an expense from the paying account that also
	-- repays `loan_principal_minor` of the loan. The whole amount is the expense;
	-- the principal part lowers the debt. See docs/decisions/0010-assets-and-loans.md.
	CONSTRAINT `transactions_loan_payment_valid` CHECK((
		(`loan_account_id` IS NULL AND `loan_principal_minor` IS NULL)
		OR (`loan_account_id` IS NOT NULL AND `loan_principal_minor` IS NOT NULL AND `type` = 'expense'
			AND typeof(`loan_principal_minor`) = 'integer' AND `loan_principal_minor` >= 0 AND `loan_principal_minor` <= `amount`
			AND `loan_account_id` <> `account_id`)
	))
);--> statement-breakpoint
INSERT INTO `transactions` (`id`, `type`, `status`, `amount`, `currency`, `account_id`, `destination_account_id`, `category_id`, `original_transaction_id`, `base_amount_minor`, `exchange_rate_scaled`, `exchange_rate_scale`, `exchange_rate_date`, `exchange_rate_source`, `base_currency_code`, `exchange_rate_base_code`, `exchange_rate_quote_code`, `destination_amount_minor`, `destination_currency_code`, `note`, `transaction_date`, `created_at`, `updated_at`, `subcategory_id`) SELECT `id`, `type`, `status`, `amount`, `currency`, `account_id`, `destination_account_id`, `category_id`, `original_transaction_id`, `base_amount_minor`, `exchange_rate_scaled`, `exchange_rate_scale`, `exchange_rate_date`, `exchange_rate_source`, `base_currency_code`, `exchange_rate_base_code`, `exchange_rate_quote_code`, `destination_amount_minor`, `destination_currency_code`, `note`, `transaction_date`, `created_at`, `updated_at`, `subcategory_id` FROM `__mc17_transactions` WHERE `type` <> 'refund';--> statement-breakpoint
INSERT INTO `transactions` (`id`, `type`, `status`, `amount`, `currency`, `account_id`, `destination_account_id`, `category_id`, `original_transaction_id`, `base_amount_minor`, `exchange_rate_scaled`, `exchange_rate_scale`, `exchange_rate_date`, `exchange_rate_source`, `base_currency_code`, `exchange_rate_base_code`, `exchange_rate_quote_code`, `destination_amount_minor`, `destination_currency_code`, `note`, `transaction_date`, `created_at`, `updated_at`, `subcategory_id`) SELECT `id`, `type`, `status`, `amount`, `currency`, `account_id`, `destination_account_id`, `category_id`, `original_transaction_id`, `base_amount_minor`, `exchange_rate_scaled`, `exchange_rate_scale`, `exchange_rate_date`, `exchange_rate_source`, `base_currency_code`, `exchange_rate_base_code`, `exchange_rate_quote_code`, `destination_amount_minor`, `destination_currency_code`, `note`, `transaction_date`, `created_at`, `updated_at`, `subcategory_id` FROM `__mc17_transactions` WHERE `type` = 'refund';--> statement-breakpoint
CREATE TABLE `recurring_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text DEFAULT 'COP' NOT NULL,
	`account_id` text NOT NULL,
	`destination_account_id` text,
	`category_id` text,
	`note` text,
	`frequency` text NOT NULL,
	`interval` integer DEFAULT 1 NOT NULL,
	`start_date` text NOT NULL,
	`next_occurrence_date` text NOT NULL,
	`end_date` text,
	`is_active` integer DEFAULT true NOT NULL,
	`ended_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL, `subcategory_id` text REFERENCES `categories`(`id`) ON UPDATE restrict ON DELETE restrict CHECK(`subcategory_id` IS NULL OR `category_id` IS NOT NULL),
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`destination_account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `recurring_type_valid` CHECK(`type` IN ('income', 'expense', 'transfer')),
	CONSTRAINT `recurring_frequency_valid` CHECK(`frequency` IN ('daily', 'weekly', 'monthly', 'yearly')),
	CONSTRAINT `recurring_amount_positive` CHECK(typeof(`amount`) = 'integer' AND `amount` > 0 AND `amount` <= 9007199254740991),
	CONSTRAINT `recurring_currency_supported` CHECK(`currency` GLOB '[A-Z][A-Z][A-Z]'),
	CONSTRAINT `recurring_interval_positive` CHECK(`interval` > 0),
	CONSTRAINT `recurring_start_date_valid` CHECK(`start_date` GLOB '????-??-??' AND date(`start_date`) = `start_date`),
	CONSTRAINT `recurring_next_date_valid` CHECK(`next_occurrence_date` GLOB '????-??-??' AND date(`next_occurrence_date`) = `next_occurrence_date`),
	CONSTRAINT `recurring_end_date_valid` CHECK(`end_date` IS NULL OR (`end_date` GLOB '????-??-??' AND date(`end_date`) = `end_date` AND `end_date` >= `start_date`)),
	CONSTRAINT `recurring_created_at_utc` CHECK(`created_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `recurring_updated_at_utc` CHECK(`updated_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `recurring_ended_at_utc` CHECK(`ended_at` IS NULL OR `ended_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `recurring_shape_valid` CHECK((
		(`type` IN ('income', 'expense') AND `destination_account_id` IS NULL AND `category_id` IS NOT NULL)
		OR
		(`type` = 'transfer' AND `destination_account_id` IS NOT NULL AND `account_id` <> `destination_account_id` AND `category_id` IS NULL)
	))
);--> statement-breakpoint
INSERT INTO `recurring_transactions` (`id`, `type`, `amount`, `currency`, `account_id`, `destination_account_id`, `category_id`, `note`, `frequency`, `interval`, `start_date`, `next_occurrence_date`, `end_date`, `is_active`, `ended_at`, `created_at`, `updated_at`, `subcategory_id`) SELECT `id`, `type`, `amount`, `currency`, `account_id`, `destination_account_id`, `category_id`, `note`, `frequency`, `interval`, `start_date`, `next_occurrence_date`, `end_date`, `is_active`, `ended_at`, `created_at`, `updated_at`, `subcategory_id` FROM `__mc17_recurring_transactions`;--> statement-breakpoint
CREATE TABLE `investment_accounts` (
	`account_id` text PRIMARY KEY NOT NULL,
	`investment_type` text NOT NULL,
	`tracking_mode` text DEFAULT 'balance' NOT NULL,
	`liquidity` text NOT NULL,
	`provider_name` text,
	`start_date` text,
	`maturity_date` text,
	`note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `investment_accounts_type_valid` CHECK(`investment_type` IN ('brokerage', 'fixed_term_deposit', 'voluntary_pension', 'investment_fund', 'private_investment', 'other')),
	CONSTRAINT `investment_accounts_tracking_mode_valid` CHECK(`tracking_mode` IN ('balance')),
	CONSTRAINT `investment_accounts_liquidity_valid` CHECK(`liquidity` IN ('liquid', 'restricted', 'locked')),
	CONSTRAINT `investment_accounts_start_date_valid` CHECK(`start_date` IS NULL OR (`start_date` GLOB '????-??-??' AND date(`start_date`) = `start_date`)),
	CONSTRAINT `investment_accounts_maturity_date_valid` CHECK(`maturity_date` IS NULL OR (`maturity_date` GLOB '????-??-??' AND date(`maturity_date`) = `maturity_date`)),
	CONSTRAINT `investment_accounts_maturity_after_start` CHECK(`start_date` IS NULL OR `maturity_date` IS NULL OR `maturity_date` >= `start_date`),
	CONSTRAINT `investment_accounts_created_at_utc` CHECK(`created_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `investment_accounts_updated_at_utc` CHECK(`updated_at` GLOB '????-??-??T??:??:??*Z')
);--> statement-breakpoint
INSERT INTO `investment_accounts` (`account_id`, `investment_type`, `tracking_mode`, `liquidity`, `provider_name`, `start_date`, `maturity_date`, `note`, `created_at`, `updated_at`) SELECT `account_id`, `investment_type`, `tracking_mode`, `liquidity`, `provider_name`, `start_date`, `maturity_date`, `note`, `created_at`, `updated_at` FROM `__mc17_investment_accounts`;--> statement-breakpoint
CREATE TABLE `investment_valuations` (
	`id` text PRIMARY KEY NOT NULL,
	`investment_account_id` text NOT NULL,
	`value_minor` integer NOT NULL,
	`basis_minor` integer NOT NULL,
	`currency_code` text NOT NULL,
	`valuation_date` text NOT NULL,
	`note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`investment_account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `investment_valuations_value_safe` CHECK(typeof(`value_minor`) = 'integer' AND `value_minor` >= 0 AND `value_minor` <= 9007199254740991),
	CONSTRAINT `investment_valuations_basis_safe` CHECK(typeof(`basis_minor`) = 'integer' AND `basis_minor` BETWEEN -9007199254740991 AND 9007199254740991),
	CONSTRAINT `investment_valuations_currency_supported` CHECK(`currency_code` GLOB '[A-Z][A-Z][A-Z]'),
	CONSTRAINT `investment_valuations_date_valid` CHECK(`valuation_date` GLOB '????-??-??' AND date(`valuation_date`) = `valuation_date`),
	CONSTRAINT `investment_valuations_created_at_utc` CHECK(`created_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `investment_valuations_updated_at_utc` CHECK(`updated_at` GLOB '????-??-??T??:??:??*Z')
);--> statement-breakpoint
INSERT INTO `investment_valuations` (`id`, `investment_account_id`, `value_minor`, `basis_minor`, `currency_code`, `valuation_date`, `note`, `created_at`, `updated_at`) SELECT `id`, `investment_account_id`, `value_minor`, `basis_minor`, `currency_code`, `valuation_date`, `note`, `created_at`, `updated_at` FROM `__mc17_investment_valuations`;--> statement-breakpoint
CREATE TABLE `credit_card_statements` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`closing_date` text NOT NULL,
	`due_date` text NOT NULL,
	`statement_balance` integer NOT NULL,
	`minimum_payment` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `credit_card_statements_period_start_valid` CHECK(`period_start` GLOB '????-??-??' AND date(`period_start`) = `period_start`),
	CONSTRAINT `credit_card_statements_period_end_valid` CHECK(`period_end` GLOB '????-??-??' AND date(`period_end`) = `period_end`),
	CONSTRAINT `credit_card_statements_closing_date_valid` CHECK(`closing_date` GLOB '????-??-??' AND date(`closing_date`) = `closing_date`),
	CONSTRAINT `credit_card_statements_due_date_valid` CHECK(`due_date` GLOB '????-??-??' AND date(`due_date`) = `due_date`),
	CONSTRAINT `credit_card_statements_period_valid` CHECK(`period_start` <= `period_end` AND `closing_date` >= `period_end` AND `due_date` >= `closing_date`),
	CONSTRAINT `credit_card_statements_balance_valid` CHECK(typeof(`statement_balance`) = 'integer' AND `statement_balance` BETWEEN 0 AND 9007199254740991),
	CONSTRAINT `credit_card_statements_minimum_valid` CHECK(typeof(`minimum_payment`) = 'integer' AND `minimum_payment` BETWEEN 0 AND `statement_balance`),
	CONSTRAINT `credit_card_statements_created_at_utc` CHECK(`created_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `credit_card_statements_updated_at_utc` CHECK(`updated_at` GLOB '????-??-??T??:??:??*Z')
);--> statement-breakpoint
INSERT INTO `credit_card_statements` (`id`, `account_id`, `period_start`, `period_end`, `closing_date`, `due_date`, `statement_balance`, `minimum_payment`, `created_at`, `updated_at`) SELECT `id`, `account_id`, `period_start`, `period_end`, `closing_date`, `due_date`, `statement_balance`, `minimum_payment`, `created_at`, `updated_at` FROM `__mc17_credit_card_statements`;--> statement-breakpoint
CREATE TABLE `transaction_splits` (
	`id` text PRIMARY KEY NOT NULL,
	`transaction_id` text NOT NULL,
	`account_id` text NOT NULL,
	`amount` integer NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE restrict ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `transaction_splits_amount_nonzero_safe` CHECK(typeof(`amount`) = 'integer' AND `amount` <> 0 AND `amount` BETWEEN -9007199254740991 AND 9007199254740991),
	CONSTRAINT `transaction_splits_position_nonnegative` CHECK(`position` >= 0)
);--> statement-breakpoint
INSERT INTO `transaction_splits` (`id`, `transaction_id`, `account_id`, `amount`, `position`) SELECT `id`, `transaction_id`, `account_id`, `amount`, `position` FROM `__mc17_transaction_splits`;--> statement-breakpoint
CREATE TABLE `recurring_occurrences` (
	`id` text PRIMARY KEY NOT NULL,
	`recurring_transaction_id` text NOT NULL,
	`scheduled_date` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`type` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text DEFAULT 'COP' NOT NULL,
	`account_id` text NOT NULL,
	`destination_account_id` text,
	`category_id` text,
	`note` text,
	`transaction_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL, `subcategory_id` text REFERENCES `categories`(`id`) ON UPDATE restrict ON DELETE restrict CHECK(`subcategory_id` IS NULL OR `category_id` IS NOT NULL),
	CONSTRAINT `recurring_occurrences_recurring_transaction_id_recurring_transactions_id_fk` FOREIGN KEY (`recurring_transaction_id`) REFERENCES `recurring_transactions`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `recurring_occurrences_account_id_accounts_id_fk` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `recurring_occurrences_destination_account_id_accounts_id_fk` FOREIGN KEY (`destination_account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `recurring_occurrences_category_id_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `recurring_occurrences_transaction_id_transactions_id_fk` FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `recurring_occurrence_status_valid` CHECK(`status` IN ('pending', 'posted', 'skipped')),
	CONSTRAINT `recurring_occurrence_type_valid` CHECK(`type` IN ('income', 'expense', 'transfer')),
	CONSTRAINT `recurring_occurrence_amount_positive` CHECK(typeof(`amount`) = 'integer' AND `amount` > 0 AND `amount` <= 9007199254740991),
	CONSTRAINT `recurring_occurrence_currency_supported` CHECK(`currency` GLOB '[A-Z][A-Z][A-Z]'),
	CONSTRAINT `recurring_occurrence_date_valid` CHECK(`scheduled_date` GLOB '????-??-??' AND date(`scheduled_date`) = `scheduled_date`),
	CONSTRAINT `recurring_occurrence_created_at_utc` CHECK(`created_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `recurring_occurrence_updated_at_utc` CHECK(`updated_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `recurring_occurrence_shape_valid` CHECK((
		(`type` IN ('income', 'expense') AND `destination_account_id` IS NULL AND `category_id` IS NOT NULL)
		OR
		(`type` = 'transfer' AND `destination_account_id` IS NOT NULL AND `account_id` <> `destination_account_id` AND `category_id` IS NULL)
	)),
	CONSTRAINT `recurring_occurrence_transaction_link_valid` CHECK((
		(`status` = 'posted' AND `transaction_id` IS NOT NULL)
		OR
		(`status` IN ('pending', 'skipped') AND `transaction_id` IS NULL)
	))
);--> statement-breakpoint
INSERT INTO `recurring_occurrences` (`id`, `recurring_transaction_id`, `scheduled_date`, `status`, `type`, `amount`, `currency`, `account_id`, `destination_account_id`, `category_id`, `note`, `transaction_id`, `created_at`, `updated_at`, `subcategory_id`) SELECT `id`, `recurring_transaction_id`, `scheduled_date`, `status`, `type`, `amount`, `currency`, `account_id`, `destination_account_id`, `category_id`, `note`, `transaction_id`, `created_at`, `updated_at`, `subcategory_id` FROM `__mc17_recurring_occurrences`;--> statement-breakpoint
CREATE UNIQUE INDEX `accounts_active_name_uidx` ON `accounts` (lower(trim(`name`))) WHERE `is_archived` = 0;--> statement-breakpoint
CREATE INDEX `accounts_archived_idx` ON `accounts` (`is_archived`);--> statement-breakpoint
CREATE INDEX `transactions_account_idx` ON `transactions` (`account_id`);--> statement-breakpoint
CREATE INDEX `transactions_category_idx` ON `transactions` (`category_id`);--> statement-breakpoint
CREATE INDEX `transactions_date_idx` ON `transactions` (`transaction_date`);--> statement-breakpoint
CREATE INDEX `transactions_destination_account_idx` ON `transactions` (`destination_account_id`);--> statement-breakpoint
CREATE INDEX `transactions_original_status_idx` ON `transactions` (`original_transaction_id`,`status`);--> statement-breakpoint
CREATE INDEX `transactions_subcategory_idx` ON `transactions` (`subcategory_id`);--> statement-breakpoint
CREATE INDEX `transactions_type_date_idx` ON `transactions` (`type`,`transaction_date`);--> statement-breakpoint
CREATE TRIGGER `transactions_refund_insert_guard`
BEFORE INSERT ON `transactions`
WHEN NEW.`type` = 'refund'
BEGIN
	SELECT CASE WHEN NOT EXISTS (
		SELECT 1
		FROM `transactions` AS original
		WHERE original.`id` = NEW.`original_transaction_id`
		  AND original.`type` = 'expense'
		  AND (NEW.`status` = 'voided' OR original.`status` = 'posted')
		  AND original.`account_id` = NEW.`account_id`
		  AND original.`transaction_date` <= NEW.`transaction_date`
		  AND NEW.`amount` <= original.`amount`
	) THEN RAISE(ABORT, 'invalid_refund_original') END;
	SELECT CASE WHEN NEW.`status` = 'posted' AND NEW.`amount` + coalesce((
		SELECT sum(existing.`amount`)
		FROM `transactions` AS existing
		WHERE existing.`original_transaction_id` = NEW.`original_transaction_id`
		  AND existing.`type` = 'refund'
		  AND existing.`status` = 'posted'
	), 0) > (
		SELECT original.`amount`
		FROM `transactions` AS original
		WHERE original.`id` = NEW.`original_transaction_id`
	) THEN RAISE(ABORT, 'refund_exceeds_original') END;
END;--> statement-breakpoint
CREATE TRIGGER `transactions_refund_update_guard`
BEFORE UPDATE ON `transactions`
WHEN OLD.`type` = 'refund' AND NOT (
	OLD.`status` = 'posted'
	AND NEW.`status` = 'voided'
	AND NEW.`id` IS OLD.`id`
	AND NEW.`type` IS OLD.`type`
	AND NEW.`amount` IS OLD.`amount`
	AND NEW.`currency` IS OLD.`currency`
	AND NEW.`account_id` IS OLD.`account_id`
	AND NEW.`destination_account_id` IS OLD.`destination_account_id`
	AND NEW.`category_id` IS OLD.`category_id`
	AND NEW.`original_transaction_id` IS OLD.`original_transaction_id`
	AND NEW.`note` IS OLD.`note`
	AND NEW.`transaction_date` IS OLD.`transaction_date`
	AND NEW.`created_at` IS OLD.`created_at`
)
BEGIN
	SELECT RAISE(ABORT, 'refund_update_not_allowed');
END;--> statement-breakpoint
CREATE TRIGGER `transactions_refunded_expense_update_guard`
BEFORE UPDATE ON `transactions`
WHEN OLD.`type` = 'expense' AND EXISTS (
	SELECT 1
	FROM `transactions` AS linked_refunds
	WHERE linked_refunds.`original_transaction_id` = OLD.`id`
	  AND linked_refunds.`type` = 'refund'
	  AND linked_refunds.`status` = 'posted'
)
BEGIN
	SELECT RAISE(ABORT, 'expense_has_posted_refunds');
END;--> statement-breakpoint
CREATE TRIGGER `transactions_subcategory_insert_guard`
BEFORE INSERT ON `transactions`
WHEN NEW.`subcategory_id` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'The subcategory must belong to the transaction category.')
	WHERE (SELECT `parent_category_id` FROM `categories` WHERE `id` = NEW.`subcategory_id`) IS NOT NEW.`category_id`;
END;--> statement-breakpoint
CREATE TRIGGER `transactions_subcategory_update_guard`
BEFORE UPDATE ON `transactions`
WHEN NEW.`subcategory_id` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'The subcategory must belong to the transaction category.')
	WHERE (SELECT `parent_category_id` FROM `categories` WHERE `id` = NEW.`subcategory_id`) IS NOT NEW.`category_id`;
END;--> statement-breakpoint
CREATE INDEX `recurring_next_date_idx` ON `recurring_transactions` (`is_active`, `next_occurrence_date`);--> statement-breakpoint
CREATE INDEX `recurring_transactions_subcategory_idx` ON `recurring_transactions` (`subcategory_id`);--> statement-breakpoint
CREATE TRIGGER `recurring_transactions_subcategory_insert_guard`
BEFORE INSERT ON `recurring_transactions`
WHEN NEW.`subcategory_id` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'The subcategory must belong to the recurring rule category.')
	WHERE (SELECT `parent_category_id` FROM `categories` WHERE `id` = NEW.`subcategory_id`) IS NOT NEW.`category_id`;
END;--> statement-breakpoint
CREATE TRIGGER `recurring_transactions_subcategory_update_guard`
BEFORE UPDATE ON `recurring_transactions`
WHEN NEW.`subcategory_id` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'The subcategory must belong to the recurring rule category.')
	WHERE (SELECT `parent_category_id` FROM `categories` WHERE `id` = NEW.`subcategory_id`) IS NOT NEW.`category_id`;
END;--> statement-breakpoint
CREATE UNIQUE INDEX `investment_valuations_account_date_uidx` ON `investment_valuations` (`investment_account_id`, `valuation_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `credit_card_statements_account_closing_uidx` ON `credit_card_statements` (`account_id`, `closing_date`);--> statement-breakpoint
CREATE INDEX `credit_card_statements_account_period_idx` ON `credit_card_statements` (`account_id`, `period_end`);--> statement-breakpoint
CREATE INDEX `credit_card_statements_due_date_idx` ON `credit_card_statements` (`due_date`);--> statement-breakpoint
CREATE INDEX `transaction_splits_account_idx` ON `transaction_splits` (`account_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `transaction_splits_transaction_account_uidx` ON `transaction_splits` (`transaction_id`,`account_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `transaction_splits_transaction_position_uidx` ON `transaction_splits` (`transaction_id`,`position`);--> statement-breakpoint
CREATE INDEX `recurring_occurrences_account_idx` ON `recurring_occurrences` (`account_id`);--> statement-breakpoint
CREATE INDEX `recurring_occurrences_category_idx` ON `recurring_occurrences` (`category_id`);--> statement-breakpoint
CREATE INDEX `recurring_occurrences_destination_account_idx` ON `recurring_occurrences` (`destination_account_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `recurring_occurrences_rule_date_uidx` ON `recurring_occurrences` (`recurring_transaction_id`,`scheduled_date`);--> statement-breakpoint
CREATE INDEX `recurring_occurrences_rule_status_idx` ON `recurring_occurrences` (`recurring_transaction_id`,`status`);--> statement-breakpoint
CREATE INDEX `recurring_occurrences_status_date_idx` ON `recurring_occurrences` (`status`,`scheduled_date`);--> statement-breakpoint
CREATE INDEX `recurring_occurrences_subcategory_idx` ON `recurring_occurrences` (`subcategory_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `recurring_occurrences_transaction_uidx` ON `recurring_occurrences` (`transaction_id`);--> statement-breakpoint
CREATE TRIGGER `recurring_occurrences_subcategory_insert_guard`
BEFORE INSERT ON `recurring_occurrences`
WHEN NEW.`subcategory_id` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'The subcategory must belong to the occurrence category.')
	WHERE (SELECT `parent_category_id` FROM `categories` WHERE `id` = NEW.`subcategory_id`) IS NOT NEW.`category_id`;
END;--> statement-breakpoint
CREATE TRIGGER `recurring_occurrences_subcategory_update_guard`
BEFORE UPDATE ON `recurring_occurrences`
WHEN NEW.`subcategory_id` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'The subcategory must belong to the occurrence category.')
	WHERE (SELECT `parent_category_id` FROM `categories` WHERE `id` = NEW.`subcategory_id`) IS NOT NEW.`category_id`;
END;--> statement-breakpoint
DROP TABLE `__mc17_recurring_occurrences`;--> statement-breakpoint
DROP TABLE `__mc17_transaction_splits`;--> statement-breakpoint
DROP TABLE `__mc17_credit_card_statements`;--> statement-breakpoint
DROP TABLE `__mc17_investment_valuations`;--> statement-breakpoint
DROP TABLE `__mc17_investment_accounts`;--> statement-breakpoint
DROP TABLE `__mc17_recurring_transactions`;--> statement-breakpoint
DROP TABLE `__mc17_transactions`;--> statement-breakpoint
DROP TABLE `__mc17_accounts`;--> statement-breakpoint

-- 4. Loan payments.
CREATE INDEX `transactions_loan_account_idx` ON `transactions` (`loan_account_id`) WHERE `loan_account_id` IS NOT NULL;--> statement-breakpoint
-- The CHECK cannot read another table: the loan must be a loan account in the
-- payment's own currency (the principal is part of the same amount).
CREATE TRIGGER `transactions_loan_payment_insert_guard`
BEFORE INSERT ON `transactions`
WHEN NEW.`loan_account_id` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'loan payment must reference a loan account in the payment currency')
	WHERE NOT EXISTS (
		SELECT 1 FROM `accounts`
		WHERE `id` = NEW.`loan_account_id` AND `type` = 'loan' AND `currency` = NEW.`currency`
	);
END;--> statement-breakpoint
CREATE TRIGGER `transactions_loan_payment_update_guard`
BEFORE UPDATE OF `loan_account_id`, `currency` ON `transactions`
WHEN NEW.`loan_account_id` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'loan payment must reference a loan account in the payment currency')
	WHERE NOT EXISTS (
		SELECT 1 FROM `accounts`
		WHERE `id` = NEW.`loan_account_id` AND `type` = 'loan' AND `currency` = NEW.`currency`
	);
END;--> statement-breakpoint
-- A cuota is not a purchase: there is nothing to refund.
CREATE TRIGGER `transactions_loan_payment_refund_guard`
BEFORE INSERT ON `transactions`
WHEN NEW.`type` = 'refund'
BEGIN
	SELECT RAISE(ABORT, 'loan payments cannot be refunded')
	WHERE EXISTS (
		SELECT 1 FROM `transactions`
		WHERE `id` = NEW.`original_transaction_id` AND `loan_account_id` IS NOT NULL
	);
END;--> statement-breakpoint

-- 5. Assets.
CREATE TABLE `assets` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`currency` text NOT NULL,
	`note` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `assets_name_not_empty` CHECK(length(trim(`name`)) > 0),
	CONSTRAINT `assets_type_valid` CHECK(`type` IN ('property', 'vehicle', 'other')),
	CONSTRAINT `assets_currency_supported` CHECK(`currency` GLOB '[A-Z][A-Z][A-Z]'),
	CONSTRAINT `assets_archived_valid` CHECK((`is_archived` = 0 AND `archived_at` IS NULL) OR (`is_archived` = 1 AND `archived_at` IS NOT NULL AND `archived_at` GLOB '????-??-??T??:??:??*Z')),
	CONSTRAINT `assets_created_at_utc` CHECK(`created_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `assets_updated_at_utc` CHECK(`updated_at` GLOB '????-??-??T??:??:??*Z')
);--> statement-breakpoint
CREATE INDEX `assets_archived_idx` ON `assets` (`is_archived`);--> statement-breakpoint
CREATE TABLE `asset_valuations` (
	`id` text PRIMARY KEY NOT NULL,
	`asset_id` text NOT NULL,
	`value_minor` integer NOT NULL,
	`valuation_date` text NOT NULL,
	`note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE restrict ON DELETE cascade,
	CONSTRAINT `asset_valuations_value_safe` CHECK(typeof(`value_minor`) = 'integer' AND `value_minor` >= 0 AND `value_minor` <= 9007199254740991),
	CONSTRAINT `asset_valuations_date_valid` CHECK(`valuation_date` GLOB '????-??-??' AND date(`valuation_date`) = `valuation_date`),
	CONSTRAINT `asset_valuations_created_at_utc` CHECK(`created_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `asset_valuations_updated_at_utc` CHECK(`updated_at` GLOB '????-??-??T??:??:??*Z')
);--> statement-breakpoint
-- One value per asset per date; also serves latest-value lookups.
CREATE UNIQUE INDEX `asset_valuations_asset_date_uidx` ON `asset_valuations` (`asset_id`, `valuation_date`);--> statement-breakpoint

-- 6. Loans.
CREATE TABLE `loan_accounts` (
	`account_id` text PRIMARY KEY NOT NULL,
	`asset_id` text,
	`monthly_payment_minor` integer,
	`payment_day` integer,
	`payment_category_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE cascade,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE restrict ON DELETE set null,
	FOREIGN KEY (`payment_category_id`) REFERENCES `categories`(`id`) ON UPDATE restrict ON DELETE set null,
	CONSTRAINT `loan_accounts_monthly_payment_valid` CHECK(`monthly_payment_minor` IS NULL OR (typeof(`monthly_payment_minor`) = 'integer' AND `monthly_payment_minor` > 0 AND `monthly_payment_minor` <= 9007199254740991)),
	CONSTRAINT `loan_accounts_payment_day_valid` CHECK(`payment_day` IS NULL OR (typeof(`payment_day`) = 'integer' AND `payment_day` BETWEEN 1 AND 31)),
	CONSTRAINT `loan_accounts_created_at_utc` CHECK(`created_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `loan_accounts_updated_at_utc` CHECK(`updated_at` GLOB '????-??-??T??:??:??*Z')
);--> statement-breakpoint
CREATE INDEX `loan_accounts_asset_idx` ON `loan_accounts` (`asset_id`);--> statement-breakpoint
CREATE TRIGGER `loan_accounts_type_insert_guard`
BEFORE INSERT ON `loan_accounts`
BEGIN
	SELECT RAISE(ABORT, 'loan metadata requires a loan account')
	WHERE NOT EXISTS (SELECT 1 FROM `accounts` WHERE `id` = NEW.`account_id` AND `type` = 'loan');
END;--> statement-breakpoint
CREATE TRIGGER `loan_accounts_category_guard`
BEFORE INSERT ON `loan_accounts`
WHEN NEW.`payment_category_id` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'loan payment category must be an expense category')
	WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`payment_category_id` AND `type` = 'expense');
END;--> statement-breakpoint
CREATE TRIGGER `loan_accounts_category_update_guard`
BEFORE UPDATE OF `payment_category_id` ON `loan_accounts`
WHEN NEW.`payment_category_id` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'loan payment category must be an expense category')
	WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`payment_category_id` AND `type` = 'expense');
END;--> statement-breakpoint
-- A loan cannot become another account type while its metadata exists.
CREATE TRIGGER `accounts_loan_type_update_guard`
BEFORE UPDATE OF `type` ON `accounts`
WHEN OLD.`type` = 'loan' AND NEW.`type` <> 'loan'
BEGIN
	SELECT RAISE(ABORT, 'a loan account cannot change type')
	WHERE EXISTS (SELECT 1 FROM `loan_accounts` WHERE `account_id` = OLD.`id`);
END;--> statement-breakpoint
CREATE TABLE `loan_balance_adjustments` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`adjustment_date` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`statement_balance_minor` integer NOT NULL,
	`note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT `loan_balance_adjustments_amount_valid` CHECK(typeof(`amount_minor`) = 'integer' AND `amount_minor` <> 0 AND `amount_minor` BETWEEN -9007199254740991 AND 9007199254740991),
	CONSTRAINT `loan_balance_adjustments_statement_valid` CHECK(typeof(`statement_balance_minor`) = 'integer' AND `statement_balance_minor` >= 0 AND `statement_balance_minor` <= 9007199254740991),
	CONSTRAINT `loan_balance_adjustments_date_valid` CHECK(`adjustment_date` GLOB '????-??-??' AND date(`adjustment_date`) = `adjustment_date`),
	CONSTRAINT `loan_balance_adjustments_created_at_utc` CHECK(`created_at` GLOB '????-??-??T??:??:??*Z'),
	CONSTRAINT `loan_balance_adjustments_updated_at_utc` CHECK(`updated_at` GLOB '????-??-??T??:??:??*Z')
);--> statement-breakpoint
CREATE INDEX `loan_balance_adjustments_account_idx` ON `loan_balance_adjustments` (`account_id`, `adjustment_date`);--> statement-breakpoint
CREATE TRIGGER `loan_balance_adjustments_type_guard`
BEFORE INSERT ON `loan_balance_adjustments`
BEGIN
	SELECT RAISE(ABORT, 'balance adjustments require a loan account')
	WHERE NOT EXISTS (SELECT 1 FROM `accounts` WHERE `id` = NEW.`account_id` AND `type` = 'loan');
END;
