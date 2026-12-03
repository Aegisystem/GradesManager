CREATE TABLE `history_entry` (
	`id` text PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`kind` text NOT NULL,
	`author_id` text NOT NULL,
	`enrollment_id` text,
	`activity_id` text,
	`reason` text,
	`details` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`section_id`) REFERENCES `section`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `history_section_idx` ON `history_entry` (`section_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `history_enrollment_idx` ON `history_entry` (`enrollment_id`);--> statement-breakpoint
-- History is append-only: nothing may change or remove an entry.
CREATE TRIGGER `history_entry_no_update` BEFORE UPDATE ON `history_entry` BEGIN SELECT RAISE(ABORT, 'history is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `history_entry_no_delete` BEFORE DELETE ON `history_entry` BEGIN SELECT RAISE(ABORT, 'history is append-only'); END;
