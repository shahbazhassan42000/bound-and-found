CREATE TYPE "public"."extension_status" AS ENUM('pending', 'granted', 'declined');--> statement-breakpoint
CREATE TABLE "book_watch" (
	"book_id" integer NOT NULL,
	"reader_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"told_at" timestamp with time zone,
	CONSTRAINT "book_watch_book_id_reader_id_pk" PRIMARY KEY("book_id","reader_id")
);
--> statement-breakpoint
CREATE TABLE "loan_extension" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "loan_extension_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" integer NOT NULL,
	"status" "extension_status" DEFAULT 'pending' NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"reader_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	"responded_by" text,
	"librarian_note" text,
	"previous_due_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "book_watch" ADD CONSTRAINT "book_watch_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_watch" ADD CONSTRAINT "book_watch_reader_id_user_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loan_extension" ADD CONSTRAINT "loan_extension_request_id_borrow_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."borrow_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loan_extension" ADD CONSTRAINT "loan_extension_responded_by_user_id_fk" FOREIGN KEY ("responded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_watch_reader_idx" ON "book_watch" USING btree ("reader_id");--> statement-breakpoint
CREATE INDEX "loan_extension_request_idx" ON "loan_extension" USING btree ("request_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "loan_extension_one_pending_idx" ON "loan_extension" USING btree ("request_id") WHERE "loan_extension"."status" = 'pending';