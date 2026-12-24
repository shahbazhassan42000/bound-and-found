ALTER TABLE "book" ADD COLUMN "copy_of" integer;--> statement-breakpoint
ALTER TABLE "book" ADD COLUMN "opens" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "book" ADD CONSTRAINT "book_copy_of_book_id_fk" FOREIGN KEY ("copy_of") REFERENCES "public"."book"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_copies_idx" ON "book" USING btree (coalesce("copy_of", "id"));