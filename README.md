# Receipts

Receipts is a work-wins journal. Log an accomplishment as it happens — with a date, category, outcome, and optional context and tags — then browse your history in the timeline, watch your progress in the insights section, and use your own evidence to draft a brag doc, self-review, or raise pitch. The fictional sample year is fully separate from your saved receipts.

The site uses plain HTML, CSS, and JavaScript, with Netlify Functions for its API. Netlify Database (Postgres) stores receipts through Drizzle, and Netlify AI Gateway runs classification and drafting through Claude. There is no frontend build step and no separate AI provider key to configure.

## How your data is stored

Each browser gets a private workspace. The workspace ID is issued by the server in an HttpOnly cookie, so it is never exposed to page scripts, and every database query is scoped to that workspace's hashed ID. Records persist across refreshes and visits on the same browser; there is no cross-device synchronization — a different browser is a different workspace. The existing browser-held workspace IDs from earlier versions are adopted into the cookie on first visit, so no records are lost.

## Run locally

Use Node.js 22 or later and the Netlify CLI, signed in and linked to this project.

```sh
npm ci
netlify dev --port 8889
```

Open `http://localhost:8889`. Database-backed requests require a Netlify Database connection with the repository's migrations applied. Netlify applies the checked-in migrations on deploy; AI Gateway must also be available on the linked project for classification and drafting. If classification is unavailable, the receipt is still saved — with a blank category until you pick one. After any schema edit, run `npx drizzle-kit generate --name <migration_name>` and commit the generated files under `netlify/database/migrations/`.

Drafts are generated fresh from your receipts each time and are not stored; copy or download any draft you want to keep.
