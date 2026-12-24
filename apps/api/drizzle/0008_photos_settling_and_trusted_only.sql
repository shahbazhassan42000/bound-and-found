CREATE TYPE "public"."photo_stage" AS ENUM('lent', 'back');--> statement-breakpoint
CREATE TYPE "public"."settled_as" AS ENUM('repaired', 'replaced', 'agreed');--> statement-breakpoint
CREATE TABLE "loan_photo" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "loan_photo_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" integer NOT NULL,
	"stage" "photo_stage" NOT NULL,
	"photo_key" text NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"added_by" text
);
--> statement-breakpoint
ALTER TABLE "book" ADD COLUMN "trusted_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "book_offer" ADD COLUMN "trusted_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "loan_review" ADD COLUMN "settled_as" "settled_as";--> statement-breakpoint
ALTER TABLE "loan_review" ADD COLUMN "settled_note" text;--> statement-breakpoint
ALTER TABLE "loan_review" ADD COLUMN "settled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "loan_review" ADD COLUMN "settled_by" text;--> statement-breakpoint
ALTER TABLE "loan_review" ADD COLUMN "owner_agrees" boolean;--> statement-breakpoint
ALTER TABLE "loan_review" ADD COLUMN "owner_note" text;--> statement-breakpoint
ALTER TABLE "loan_review" ADD COLUMN "owner_answered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "loan_photo" ADD CONSTRAINT "loan_photo_request_id_borrow_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."borrow_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loan_photo" ADD CONSTRAINT "loan_photo_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "loan_photo_request_idx" ON "loan_photo" USING btree ("request_id","id");--> statement-breakpoint
ALTER TABLE "loan_review" ADD CONSTRAINT "loan_review_settled_by_user_id_fk" FOREIGN KEY ("settled_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;