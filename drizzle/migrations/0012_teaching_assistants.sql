CREATE TABLE `assistant_activity` (
	`assistant_id` text NOT NULL,
	`activity_id` text NOT NULL,
	PRIMARY KEY(`assistant_id`, `activity_id`),
	FOREIGN KEY (`assistant_id`) REFERENCES `teaching_assistant`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`activity_id`) REFERENCES `activity`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `teaching_assistant` (
	`id` text PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`email` text NOT NULL,
	`invited_at` integer NOT NULL,
	`removed_at` integer,
	FOREIGN KEY (`section_id`) REFERENCES `section`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `teaching_assistant_section_idx` ON `teaching_assistant` (`section_id`);--> statement-breakpoint
CREATE INDEX `teaching_assistant_email_idx` ON `teaching_assistant` (`email`);