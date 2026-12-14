# Receipts

Receipts is a browser-scoped journal of work accomplishments with AI-assisted tagging and review drafts.

- `public/` is the published site. Keep the UI in plain HTML, CSS, and browser JavaScript; write user and model text with DOM text APIs.
- `netlify/functions/` contains the receipt and draft APIs. Keep database access and model calls on the server. Every saved-receipt query must be scoped to the hashed browser workspace ID.
- `db/` owns the Drizzle schema and Netlify Database client. After schema edits, run `npx drizzle-kit generate --name <migration_name>` and include the generated files from `netlify/database/migrations/`.
- `lib/` holds shared request helpers, AI access, and the fictional sample year. Sample data is deliberately read-only and never inserted into the visitor's work log. Do not persist generated drafts unless the product requirements change.

Use descriptive names and small modules. The deployment publishes `public/` as-is and bundles the two Netlify Functions.
