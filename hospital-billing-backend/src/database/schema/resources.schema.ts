import { pgTable, serial, varchar, numeric, boolean, uniqueIndex } from 'drizzle-orm/pg-core';

export const resources = pgTable('resources', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  type: varchar('type', { length: 40 }).notNull(),
  hourlyRate: numeric('hourly_rate', { precision: 12, scale: 2 }).notNull(),
  active: boolean('active').notNull().default(true),
}, (table) => ({
  nameUnique: uniqueIndex('resources_name_unique').on(table.name),
}));
