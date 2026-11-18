CREATE TABLE `app_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `journal` (
	`id` text PRIMARY KEY NOT NULL,
	`operation` text NOT NULL,
	`agent_id` text NOT NULL,
	`source_id` text NOT NULL,
	`resource_name` text NOT NULL,
	`target_path` text NOT NULL,
	`stage_path` text,
	`backup_id` text,
	`expected_source_hash` text,
	`expected_target_hash` text,
	`state` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`failure` text,
	CONSTRAINT "journal_operation" CHECK("journal"."operation" in ('install', 'remove', 'restore')),
	CONSTRAINT "journal_state" CHECK("journal"."state" in ('planned', 'backed-up', 'staged', 'swapped', 'verified', 'committed', 'failed', 'unresolved'))
);
--> statement-breakpoint
CREATE TABLE `last_scan` (
	`id` integer PRIMARY KEY NOT NULL,
	`generation` integer NOT NULL,
	`started_at` text NOT NULL,
	`completed_at` text NOT NULL,
	`payload` text NOT NULL,
	CONSTRAINT "last_scan_single_row" CHECK("last_scan"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `managed_installation` (
	`agent_id` text NOT NULL,
	`kind` text NOT NULL,
	`path` text NOT NULL,
	`tree_hash` text NOT NULL,
	`installed_at` text NOT NULL,
	`origin_kind` text NOT NULL,
	`origin_path` text NOT NULL,
	`backup_id` text,
	PRIMARY KEY(`agent_id`, `path`),
	CONSTRAINT "managed_installation_origin_kind" CHECK("managed_installation"."origin_kind" in ('local-path', 'git-url'))
);
