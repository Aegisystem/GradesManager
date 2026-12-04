CREATE TABLE `absence` (
	`session_id` text NOT NULL,
	`enrollment_id` text NOT NULL,
	`excused` integer DEFAULT false NOT NULL,
	`recorded_by` text NOT NULL,
	`recorded_at` integer NOT NULL,
	PRIMARY KEY(`session_id`, `enrollment_id`),
	FOREIGN KEY (`session_id`) REFERENCES `class_session`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `absence_enrollment_idx` ON `absence` (`enrollment_id`);--> statement-breakpoint
CREATE TABLE `class_session` (
	`id` text PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`date` text NOT NULL,
	`kind` text NOT NULL,
	`cancelled_at` integer,
	`taken_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`section_id`) REFERENCES `section`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `class_session_section_date_idx` ON `class_session` (`section_id`,`date`);--> statement-breakpoint
ALTER TABLE `section` ADD `schedule` text;