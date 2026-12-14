import { and, desc, eq } from "drizzle-orm";
import { getDatabase } from "../../db/index.ts";
import { entries } from "../../db/schema.ts";
import { sampleEntries } from "../../lib/sample.mjs";
import {
  CATEGORIES, ENTRY_LIMIT, classify, cleanTags, json, optionalText,
  readObject, validDate, visitorKey,
} from "../../lib/workspace.mjs";

function receiptFields() {
  return {
    id: entries.id,
    title: entries.title,
    body: entries.body,
    context: entries.context,
    outcome: entries.outcome,
    category: entries.category,
    tags: entries.tags,
    date: entries.happenedOn,
  };
}

function validate(data) {
  const body = typeof data.body === "string" ? data.body.trim() : "";
  if (!body) return { error: "Describe what you got done." };
  if (body.length > 500) return { error: "Keep the main description within 500 characters." };
  const title = optionalText(data.title, 120);
  const context = optionalText(data.context, 2000);
  const outcome = optionalText(data.outcome, 500);
  let category = typeof data.category === "string" ? data.category.trim().toLowerCase() : "";
  if (category && !CATEGORIES.includes(category)) return { error: "Pick a category from the list." };
  const tags = cleanTags(data.tags);
  return { title, body, context, outcome, category, tags };
}

export default async (request: Request) => {
  if (!["GET", "POST", "PATCH", "DELETE"].includes(request.method)) {
    return json({ error: "Method not allowed." }, 405, { Allow: "GET, POST, PATCH, DELETE" });
  }
  const visitor = visitorKey(request);
  if (!visitor) return json({ error: "This workspace could not be opened. Reload the page and try again." }, 400);
  const params = new URL(request.url).searchParams;
  if (request.method === "GET" && params.get("sample") === "1") return json(sampleEntries);

  try {
    const db = getDatabase();
    const owned = eq(entries.visitor, visitor);

    if (request.method === "GET") {
      const rows = await db.select(receiptFields()).from(entries).where(owned)
        .orderBy(desc(entries.happenedOn), desc(entries.id)).limit(ENTRY_LIMIT);
      return json(rows);
    }

    if (request.method === "POST") {
      const data = await readObject(request);
      const fields = validate(data);
      if (fields.error) return json({ error: fields.error }, 400);
      if (!validDate(data.date)) return json({ error: "Choose a valid date for this receipt." }, 400);
      if (await db.$count(entries, owned) >= ENTRY_LIMIT) {
        return json({ error: "You’ve reached 500 receipts. Remove one to make room." }, 409);
      }
      if (!fields.category) {
        const ai = await classify(fields.body);
        fields.category = ai.category;
        fields.tags = [...new Set([...fields.tags, ...ai.tags])].slice(0, 8);
      }
      const [entry] = await db.insert(entries).values({
        visitor, title: fields.title, body: fields.body, context: fields.context,
        outcome: fields.outcome, category: fields.category, tags: fields.tags,
        happenedOn: data.date,
      }).returning(receiptFields());
      return json(entry, 201);
    }

    const id = Number(params.get("id"));
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) return json({ error: "Invalid receipt." }, 400);

    if (request.method === "PATCH") {
      const data = await readObject(request);
      const fields = validate(data);
      if (fields.error) return json({ error: fields.error }, 400);
      if (!validDate(data.date)) return json({ error: "Choose a valid date for this receipt." }, 400);
      const [existing] = await db.select({ category: entries.category }).from(entries).where(and(owned, eq(entries.id, id)));
      if (!existing) return json({ error: "That receipt is no longer in this workspace." }, 404);
      const category = fields.category || existing.category;
      const tags = category && !fields.category
        ? [...new Set([...fields.tags, category])].slice(0, 8)
        : fields.tags;
      const [updated] = await db.update(entries).set({
        title: fields.title, body: fields.body, context: fields.context,
        outcome: fields.outcome, category, tags,
        happenedOn: data.date, updatedAt: new Date(),
      }).where(and(owned, eq(entries.id, id))).returning(receiptFields());
      if (!updated) return json({ error: "That receipt is no longer in this workspace." }, 404);
      return json(updated);
    }

    const [removed] = await db.delete(entries).where(and(owned, eq(entries.id, id))).returning({ id: entries.id });
    if (!removed) return json({ error: "That receipt is no longer in this workspace." }, 404);
    return json({ ok: true });
  } catch (error) {
    console.error("entries failed", request.method, error);
    return json({ error: "The receipt log is temporarily unavailable. Try again in a moment." }, 503);
  }
};

export const config = { path: "/api/entries" };
