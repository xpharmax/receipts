CREATE TABLE "entries" (
	"id" serial PRIMARY KEY,
	"visitor" text NOT NULL,
	"body" text NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"happened_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "entries_visitor_date_idx" ON "entries" ("visitor","happened_on","id");