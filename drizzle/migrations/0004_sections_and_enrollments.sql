CREATE TABLE `enrollment` (
	`id` text PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`student_code` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`position` integer NOT NULL,
	`withdrawn_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`section_id`) REFERENCES `section`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `enrollment_section_code_idx` ON `enrollment` (`section_id`,`student_code`);--> statement-breakpoint
CREATE INDEX `enrollment_email_idx` ON `enrollment` (`email`);--> statement-breakpoint
CREATE TABLE `section` (
	`id` text PRIMARY KEY NOT NULL,
	`term_id` text NOT NULL,
	`subject_code` text NOT NULL,
	`subject_name` text NOT NULL,
	`section_number` text NOT NULL,
	`teacher_id` text NOT NULL,
	`teacher_name` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`term_id`) REFERENCES `term`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `teacher`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `section_term_subject_number_idx` ON `section` (`term_id`,`subject_code`,`section_number`);--> statement-breakpoint
CREATE INDEX `section_teacher_idx` ON `section` (`teacher_id`);