ALTER TABLE "borrow_request" DROP CONSTRAINT "borrow_request_reader_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "borrow_request" ALTER COLUMN "reader_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "alert_settings" ADD COLUMN "new_books" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "book" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "google_read_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "halted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "borrow_request" ADD CONSTRAINT "borrow_request_reader_id_user_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;