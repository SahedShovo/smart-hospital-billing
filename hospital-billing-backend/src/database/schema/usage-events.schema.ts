import { pgTable, serial, varchar, integer, timestamp, uniqueIndex, index } from 'drizzle-orm/pg-core';
import { patients } from './patients.schema';
import { resources } from './resources.schema';

export const usageEvents = pgTable('usage_events', {
  id: serial('id').primaryKey(),
  eventId: varchar('event_id', { length: 100 }).notNull(),
  resourceId: integer('resource_id').notNull().references(() => resources.id),
  patientId: integer('patient_id').notNull().references(() => patients.id),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('DRAFT'),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  eventIdUnique: uniqueIndex('usage_events_event_id_unique').on(table.eventId),
  statusReceivedAtIdx: index('usage_events_status_received_at_idx').on(table.status, table.receivedAt),
}));
