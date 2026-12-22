CREATE TYPE "public"."book_offer_status" AS ENUM('pending', 'listed', 'declined');--> statement-breakpoint
CREATE TABLE "book_offer" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "book_offer_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"reader_id" text NOT NULL,
	"title" text NOT NULL,
	"author" text,
	"city" text NOT NULL,
	"contact" text,
	"borrow_days" smallint DEFAULT 30 NOT NULL,
	"reader_note" text,
	"status" "book_offer_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	"responded_by" text,
	"librarian_note" text,
	"book_id" integer,
	CONSTRAINT "book_offer_borrow_days_check" CHECK ("book_offer"."borrow_days" between 1 and 365)
);
--> statement-breakpoint
ALTER TABLE "book_offer" ADD CONSTRAINT "book_offer_reader_id_user_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_offer" ADD CONSTRAINT "book_offer_responded_by_user_id_fk" FOREIGN KEY ("responded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_offer" ADD CONSTRAINT "book_offer_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_offer_reader_idx" ON "book_offer" USING btree ("reader_id","created_at");--> statement-breakpoint
CREATE INDEX "book_offer_pending_idx" ON "book_offer" USING btree ("created_at") WHERE "book_offer"."status" = 'pending';