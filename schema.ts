import { date, index, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const entries = pgTable("entries", {
  id: serial().primaryKey(),
  visitor: text().notNull(),
  title: text(),
  body: text().notNull(),
  context: text(),
  outcome: text(),
  category: text().notNull().default(""),
  tags: text().array().notNull().default([]),
  happenedOn: date("happened_on", { mode: "string" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("entries_visitor_date_idx").on(table.visitor, table.happenedOn, table.id)]);
