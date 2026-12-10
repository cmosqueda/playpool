CREATE TABLE `episode_playback` (
	`media_id` text NOT NULL,
	`season` integer NOT NULL,
	`episode` integer NOT NULL,
	`progress_seconds` real NOT NULL,
	`duration_seconds` real NOT NULL,
	PRIMARY KEY(`media_id`, `season`, `episode`),
	FOREIGN KEY (`media_id`) REFERENCES `library_titles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `playlist_items` (
	`playlist_id` text NOT NULL,
	`media_id` text NOT NULL,
	`added_at` integer NOT NULL,
	PRIMARY KEY(`playlist_id`, `media_id`),
	FOREIGN KEY (`playlist_id`) REFERENCES `playlists`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_id`) REFERENCES `library_titles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `playlist_items_media_idx` ON `playlist_items` (`media_id`);--> statement-breakpoint
CREATE TABLE `playlists` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `preferences` (
	`id` integer PRIMARY KEY NOT NULL,
	`preferred_audio` text NOT NULL,
	`auto_next_episode` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `saved_episodes` (
	`media_id` text NOT NULL,
	`season` integer NOT NULL,
	`episode` integer NOT NULL,
	`title` text NOT NULL,
	`thumbnail_url` text,
	`saved_at` integer NOT NULL,
	PRIMARY KEY(`media_id`, `season`, `episode`),
	FOREIGN KEY (`media_id`) REFERENCES `library_titles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `saved_hls_streams` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`stream_url` text NOT NULL,
	`added_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `library_titles` (
	`id` text PRIMARY KEY NOT NULL,
	`external_id` text NOT NULL,
	`media_type` text NOT NULL,
	`title` text NOT NULL,
	`poster_url` text,
	`backdrop_url` text,
	`release_year` integer,
	`rating` real,
	`genres` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `watch_history` (
	`media_id` text PRIMARY KEY NOT NULL,
	`season` integer NOT NULL,
	`episode` integer NOT NULL,
	`audio` text NOT NULL,
	`provider` text NOT NULL,
	`progress_seconds` real NOT NULL,
	`duration_seconds` real NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `library_titles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `watchlist` (
	`media_id` text PRIMARY KEY NOT NULL,
	`added_at` integer NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `library_titles`(`id`) ON UPDATE no action ON DELETE cascade
);
