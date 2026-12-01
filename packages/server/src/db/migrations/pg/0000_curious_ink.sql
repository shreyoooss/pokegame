CREATE TYPE "public"."creature_location" AS ENUM('party', 'box', 'daycare', 'trade_escrow');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"last_login_at" timestamp with time zone,
	"is_banned" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"character_id" uuid,
	"action" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "characters" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"appearance" jsonb NOT NULL,
	"map_id" text NOT NULL,
	"pos_x" integer NOT NULL,
	"pos_y" integer NOT NULL,
	"facing" text NOT NULL,
	"money" integer DEFAULT 0 NOT NULL,
	"play_time_sec" integer DEFAULT 0 NOT NULL,
	"badges" jsonb NOT NULL,
	"flags" jsonb NOT NULL,
	"dex" jsonb NOT NULL,
	"world_clock" jsonb NOT NULL,
	"rng_state" integer DEFAULT 1 NOT NULL,
	"box_names" jsonb NOT NULL,
	"meta_version" text DEFAULT '0.1.0' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "creatures" (
	"uid" uuid PRIMARY KEY NOT NULL,
	"owner_character_id" uuid NOT NULL,
	"location" "creature_location" NOT NULL,
	"party_slot" integer,
	"box_index" integer,
	"box_slot" integer,
	"data" jsonb NOT NULL,
	"species_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_items" (
	"character_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"pocket" text NOT NULL,
	"qty" integer NOT NULL,
	CONSTRAINT "inventory_items_pk" PRIMARY KEY("character_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "quests" (
	"character_id" uuid NOT NULL,
	"quest_id" text NOT NULL,
	"status" text NOT NULL,
	"progress" jsonb NOT NULL,
	CONSTRAINT "quests_pk" PRIMARY KEY("character_id","quest_id")
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creatures" ADD CONSTRAINT "creatures_owner_character_id_characters_id_fk" FOREIGN KEY ("owner_character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quests" ADD CONSTRAINT "quests_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_username_uq" ON "accounts" USING btree ("username");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_email_uq" ON "accounts" USING btree ("email");--> statement-breakpoint
CREATE INDEX "audit_log_character_idx" ON "audit_log" USING btree ("character_id");--> statement-breakpoint
CREATE INDEX "audit_log_created_at_idx" ON "audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "characters_name_uq" ON "characters" USING btree ("name");--> statement-breakpoint
CREATE INDEX "characters_account_id_idx" ON "characters" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "creatures_owner_idx" ON "creatures" USING btree ("owner_character_id");--> statement-breakpoint
CREATE INDEX "creatures_species_id_idx" ON "creatures" USING btree ("species_id");--> statement-breakpoint
CREATE UNIQUE INDEX "creatures_owner_party_slot_uq" ON "creatures" USING btree ("owner_character_id","party_slot");--> statement-breakpoint
CREATE UNIQUE INDEX "creatures_owner_box_slot_uq" ON "creatures" USING btree ("owner_character_id","box_index","box_slot");--> statement-breakpoint
CREATE INDEX "inventory_items_character_idx" ON "inventory_items" USING btree ("character_id");--> statement-breakpoint
CREATE INDEX "quests_character_idx" ON "quests" USING btree ("character_id");