CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_login_at` integer,
	`is_banned` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `accounts_username_uq` ON `accounts` (`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `accounts_email_uq` ON `accounts` (`email`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`character_id` text,
	`action` text NOT NULL,
	`payload` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`character_id`) REFERENCES `characters`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `audit_log_character_idx` ON `audit_log` (`character_id`);--> statement-breakpoint
CREATE INDEX `audit_log_created_at_idx` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE TABLE `characters` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`name` text NOT NULL,
	`appearance` text NOT NULL,
	`map_id` text NOT NULL,
	`pos_x` integer NOT NULL,
	`pos_y` integer NOT NULL,
	`facing` text NOT NULL,
	`money` integer DEFAULT 0 NOT NULL,
	`play_time_sec` integer DEFAULT 0 NOT NULL,
	`badges` text NOT NULL,
	`flags` text NOT NULL,
	`dex` text NOT NULL,
	`world_clock` text NOT NULL,
	`rng_state` integer DEFAULT 1 NOT NULL,
	`box_names` text NOT NULL,
	`meta_version` text DEFAULT '0.1.0' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `characters_name_uq` ON `characters` (`name`);--> statement-breakpoint
CREATE INDEX `characters_account_id_idx` ON `characters` (`account_id`);--> statement-breakpoint
CREATE TABLE `creatures` (
	`uid` text PRIMARY KEY NOT NULL,
	`owner_character_id` text NOT NULL,
	`location` text NOT NULL,
	`party_slot` integer,
	`box_index` integer,
	`box_slot` integer,
	`data` text NOT NULL,
	`species_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_character_id`) REFERENCES `characters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `creatures_owner_idx` ON `creatures` (`owner_character_id`);--> statement-breakpoint
CREATE INDEX `creatures_species_id_idx` ON `creatures` (`species_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `creatures_owner_party_slot_uq` ON `creatures` (`owner_character_id`,`party_slot`);--> statement-breakpoint
CREATE UNIQUE INDEX `creatures_owner_box_slot_uq` ON `creatures` (`owner_character_id`,`box_index`,`box_slot`);--> statement-breakpoint
CREATE TABLE `inventory_items` (
	`character_id` text NOT NULL,
	`item_id` text NOT NULL,
	`pocket` text NOT NULL,
	`qty` integer NOT NULL,
	PRIMARY KEY(`character_id`, `item_id`),
	FOREIGN KEY (`character_id`) REFERENCES `characters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `inventory_items_character_idx` ON `inventory_items` (`character_id`);--> statement-breakpoint
CREATE TABLE `quests` (
	`character_id` text NOT NULL,
	`quest_id` text NOT NULL,
	`status` text NOT NULL,
	`progress` text NOT NULL,
	PRIMARY KEY(`character_id`, `quest_id`),
	FOREIGN KEY (`character_id`) REFERENCES `characters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `quests_character_idx` ON `quests` (`character_id`);