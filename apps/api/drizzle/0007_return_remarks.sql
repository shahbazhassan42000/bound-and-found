CREATE TYPE "public"."book_condition" AS ENUM('good', 'worn', 'damaged', 'lost');--> statement-breakpoint
CREATE TABLE "loan_review" (
	"request_id" integer PRIMARY KEY NOT NULL,
	"condition" "book_condition" NOT NULL,
	"note" text,
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" text
);
--> statement-breakpoint
ALTER TABLE "loan_review" ADD CONSTRAINT "loan_review_request_id_borrow_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."borrow_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loan_review" ADD CONSTRAINT "loan_review_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;