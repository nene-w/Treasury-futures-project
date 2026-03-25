ALTER TABLE `email_configs` MODIFY COLUMN `toEmails` json;--> statement-breakpoint
ALTER TABLE `indicators` MODIFY COLUMN `appliedContracts` json;--> statement-breakpoint
ALTER TABLE `tq_configs` MODIFY COLUMN `subscribedContracts` json;