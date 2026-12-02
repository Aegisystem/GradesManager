CREATE TABLE `activity` (
	`id` text PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`category_id` text NOT NULL,
	`name` text NOT NULL,
	`brief_url` text,
	`requires_on_time` integer DEFAULT true NOT NULL,
	`position` integer NOT NULL,
	`published_at` integer,
	FOREIGN KEY (`section_id`) REFERENCES `section`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `activity_section_idx` ON `activity` (`section_id`);--> statement-breakpoint
CREATE INDEX `activity_category_idx` ON `activity` (`category_id`);--> statement-breakpoint
CREATE TABLE `category` (
	`id` text PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`grading_period_id` text NOT NULL,
	`name` text NOT NULL,
	`weight` integer NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`section_id`) REFERENCES `section`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`grading_period_id`) REFERENCES `grading_period`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `category_section_idx` ON `category` (`section_id`);--> statement-breakpoint
CREATE TABLE `criterion` (
	`id` text PRIMARY KEY NOT NULL,
	`activity_id` text NOT NULL,
	`name` text NOT NULL,
	`weight` integer NOT NULL,
	`kind` text NOT NULL,
	`max_points` integer,
	`position` integer NOT NULL,
	FOREIGN KEY (`activity_id`) REFERENCES `activity`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `criterion_activity_idx` ON `criterion` (`activity_id`);--> statement-breakpoint
CREATE TABLE `grading_period` (
	`id` text PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	`reports_on` text,
	FOREIGN KEY (`section_id`) REFERENCES `section`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `grading_period_section_position_idx` ON `grading_period` (`section_id`,`position`);