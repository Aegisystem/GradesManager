CREATE TABLE `activity_mark` (
	`activity_id` text NOT NULL,
	`enrollment_id` text NOT NULL,
	`late` integer DEFAULT false NOT NULL,
	`not_submitted` integer DEFAULT false NOT NULL,
	`feedback` text,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`activity_id`, `enrollment_id`),
	FOREIGN KEY (`activity_id`) REFERENCES `activity`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `criterion_grade` (
	`enrollment_id` text NOT NULL,
	`criterion_id` text NOT NULL,
	`value` integer NOT NULL,
	`graded_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`enrollment_id`, `criterion_id`),
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`criterion_id`) REFERENCES `criterion`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `criterion_grade_criterion_idx` ON `criterion_grade` (`criterion_id`);