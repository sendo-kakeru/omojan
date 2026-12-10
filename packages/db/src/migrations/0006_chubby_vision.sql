-- drizzle-kit が生成する `ALTER TABLE ... DROP COLUMN` は、game_id / round_id が FOREIGN KEY 定義に含まれるため失敗する。
-- テーブルを再作成して2列を外す（player_card を参照するテーブルはない）
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_player_card` (
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`submission_id` text,
	`text` text NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`submission_id`) REFERENCES `submission`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_player_card`("created_at", "updated_at", "id", "player_id", "submission_id", "text") SELECT "created_at", "updated_at", "id", "player_id", "submission_id", "text" FROM `player_card`;--> statement-breakpoint
DROP TABLE `player_card`;--> statement-breakpoint
ALTER TABLE `__new_player_card` RENAME TO `player_card`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `player_card_player_id_idx` ON `player_card` (`player_id`);
