CREATE TYPE "public"."help_kind" AS ENUM('text', 'voice', 'answer', 'suggestions', 'handover');--> statement-breakpoint
CREATE TYPE "public"."help_sender" AS ENUM('reader', 'bot', 'librarian');--> statement-breakpoint
CREATE TYPE "public"."help_status" AS ENUM('bot', 'waiting', 'answered');--> statement-breakpoint
CREATE TABLE "faq" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "faq_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"asked" integer DEFAULT 0 NOT NULL,
	"helped" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
CREATE TABLE "faq_wording" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "faq_wording_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"faq_id" integer NOT NULL,
	"wording" text NOT NULL,
	"learned" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "help_chat" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "help_chat_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"reader_id" text NOT NULL,
	"status" "help_status" DEFAULT 'bot' NOT NULL,
	"waiting_since" timestamp with time zone,
	"answered_at" timestamp with time zone,
	"staff_told_at" timestamp with time zone,
	"reader_told_at" timestamp with time zone,
	CONSTRAINT "help_chat_reader_id_unique" UNIQUE("reader_id")
);
--> statement-breakpoint
CREATE TABLE "help_message" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "help_message_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"chat_id" integer NOT NULL,
	"sender" "help_sender" NOT NULL,
	"author_id" text,
	"kind" "help_kind" DEFAULT 'text' NOT NULL,
	"body" text,
	"voice_key" text,
	"voice_seconds" smallint,
	"topics" jsonb,
	"about_id" integer,
	"helped" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "help_presence" (
	"chat_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"seen_at" timestamp with time zone,
	"typing_at" timestamp with time zone,
	"read_id" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "help_presence_chat_id_user_id_pk" PRIMARY KEY("chat_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "alert_settings" ADD COLUMN "questions" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "faq" ADD CONSTRAINT "faq_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faq_wording" ADD CONSTRAINT "faq_wording_faq_id_faq_id_fk" FOREIGN KEY ("faq_id") REFERENCES "public"."faq"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_chat" ADD CONSTRAINT "help_chat_reader_id_user_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_message" ADD CONSTRAINT "help_message_chat_id_help_chat_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."help_chat"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_message" ADD CONSTRAINT "help_message_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_message" ADD CONSTRAINT "help_message_about_id_help_message_id_fk" FOREIGN KEY ("about_id") REFERENCES "public"."help_message"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_presence" ADD CONSTRAINT "help_presence_chat_id_help_chat_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."help_chat"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "help_presence" ADD CONSTRAINT "help_presence_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "faq_wording_once_idx" ON "faq_wording" USING btree ("faq_id",lower("wording"));--> statement-breakpoint
CREATE INDEX "help_message_chat_idx" ON "help_message" USING btree ("chat_id","id");