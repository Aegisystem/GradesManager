CREATE TABLE `bonus_point` (
	`id` text PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`enrollment_id` text NOT NULL,
	`amount` integer NOT NULL,
	`reason` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`removed_by` text,
	`removed_at` integer,
	FOREIGN KEY (`section_id`) REFERENCES `section`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `bonus_point_section_idx` ON `bonus_point` (`section_id`);--> statement-breakpoint
CREATE INDEX `bonus_point_enrollment_idx` ON `bonus_point` (`enrollment_id`);