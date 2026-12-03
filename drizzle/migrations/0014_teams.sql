CREATE TABLE `team` (
	`id` text PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`section_id`) REFERENCES `section`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `team_section_idx` ON `team` (`section_id`);--> statement-breakpoint
CREATE TABLE `team_member` (
	`team_id` text NOT NULL,
	`enrollment_id` text NOT NULL,
	PRIMARY KEY(`team_id`, `enrollment_id`),
	FOREIGN KEY (`team_id`) REFERENCES `team`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_member_enrollment_id_unique` ON `team_member` (`enrollment_id`);--> statement-breakpoint
ALTER TABLE `activity` ADD `by_team` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_mark` ADD `override` integer DEFAULT false NOT NULL;