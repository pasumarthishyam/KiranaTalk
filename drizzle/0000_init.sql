CREATE TABLE `buyer_items` (
	`buyer_id` integer NOT NULL,
	`item_id` integer NOT NULL,
	`usual_qty_milli` integer NOT NULL,
	`unit` text NOT NULL,
	`last_rate_paise` integer,
	`last_rate_at` integer,
	`times_ordered` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`buyer_id`, `item_id`),
	FOREIGN KEY (`buyer_id`) REFERENCES `buyers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `buyers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`name` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `buyers_shop_idx` ON `buyers` (`shop_id`);--> statement-breakpoint
CREATE TABLE `corrections` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`order_line_id` integer,
	`field` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `corrections_order_idx` ON `corrections` (`order_id`);--> statement-breakpoint
CREATE TABLE `items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`name_en` text NOT NULL,
	`name_te` text,
	`name_hi` text,
	`aliases` text DEFAULT '[]' NOT NULL,
	`default_unit` text NOT NULL,
	`rate_paise` integer,
	`rate_updated_at` integer,
	`rate_type` text DEFAULT 'fixed' NOT NULL,
	`is_starter` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `items_shop_idx` ON `items` (`shop_id`);--> statement-breakpoint
CREATE TABLE `order_lines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`item_id` integer,
	`heard_text` text DEFAULT '' NOT NULL,
	`qty_milli` integer NOT NULL,
	`unit` text NOT NULL,
	`rate_paise` integer,
	`amount_paise` integer DEFAULT 0 NOT NULL,
	`confidence` real DEFAULT 1 NOT NULL,
	`flags` text DEFAULT '[]' NOT NULL,
	`usual_qty_milli` integer,
	`position` integer NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `order_lines_order_idx` ON `order_lines` (`order_id`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`buyer_id` integer,
	`bill_no` integer NOT NULL,
	`source` text NOT NULL,
	`audio_path` text,
	`transcript` text,
	`extract` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`total_paise` integer DEFAULT 0 NOT NULL,
	`speech_provider` text NOT NULL,
	`understanding_provider` text NOT NULL,
	`processing_ms` integer DEFAULT 0 NOT NULL,
	`not_available` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`sent_at` integer,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`buyer_id`) REFERENCES `buyers`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_shop_bill_idx` ON `orders` (`shop_id`,`bill_no`);--> statement-breakpoint
CREATE INDEX `orders_shop_created_idx` ON `orders` (`shop_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `orders_buyer_idx` ON `orders` (`buyer_id`);--> statement-breakpoint
CREATE TABLE `shops` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`language` text DEFAULT 'te' NOT NULL,
	`is_demo` integer DEFAULT false NOT NULL,
	`last_bill_seq` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
