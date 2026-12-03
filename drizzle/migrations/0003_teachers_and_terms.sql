CREATE TABLE `teacher` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`invited_at` integer NOT NULL,
	`deactivated_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `teacher_email_unique` ON `teacher` (`email`);--> statement-breakpoint
CREATE TABLE `term` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`starts_on` text NOT NULL,
	`ends_on` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `term_code_unique` ON `term` (`code`);