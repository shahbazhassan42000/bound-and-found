CREATE TYPE "public"."given_back_status" AS ENUM('pending', 'confirmed', 'declined');--> statement-breakpoint
CREATE TABLE "given_back" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "given_back_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" integer NOT NULL,
	"status" "given_back_status" DEFAULT 'pending' NOT NULL,
	"back_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	"responded_by" text,
	"librarian_note" text
);
--> statement-breakpoint
ALTER TABLE "given_back" ADD CONSTRAINT "given_back_request_id_borrow_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."borrow_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "given_back" ADD CONSTRAINT "given_back_responded_by_user_id_fk" FOREIGN KEY ("responded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "given_back_request_idx" ON "given_back" USING btree ("request_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "given_back_one_pending_idx" ON "given_back" USING btree ("request_id") WHERE "given_back"."status" = 'pending';