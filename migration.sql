ALTER TABLE "entries" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "context" text;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "category" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;