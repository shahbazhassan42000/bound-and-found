CREATE TYPE "public"."gender" AS ENUM('woman', 'man', 'non_binary', 'other');--> statement-breakpoint
CREATE TABLE "profile" (
	"user_id" text PRIMARY KEY NOT NULL,
	"photo_key" text,
	"tag" text,
	"bio" text,
	"reads" text,
	"occupation" text,
	"phone" text,
	"address" text,
	"gender" "gender",
	"birth_date" date
);
--> statement-breakpoint
ALTER TABLE "alert_settings" ALTER COLUMN "reminder_enabled" SET DEFAULT true;--> statement-breakpoint
ALTER TABLE "alert_settings" ALTER COLUMN "reminder_frequency" SET DEFAULT 'weekday';--> statement-breakpoint
ALTER TABLE "alert_settings" ADD COLUMN "enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "alert_settings" ADD COLUMN "loans" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "profile" ADD CONSTRAINT "profile_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;