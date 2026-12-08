CREATE TABLE IF NOT EXISTS "resources" (
  "id" serial PRIMARY KEY NOT NULL,
  "name" varchar(100) NOT NULL,
  "type" varchar(40) NOT NULL,
  "hourly_rate" numeric(12, 2) NOT NULL,
  "active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resources_name_unique" ON "resources" USING btree ("name");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "usage_events" (
  "id" serial PRIMARY KEY NOT NULL,
  "event_id" varchar(100) NOT NULL,
  "resource_id" integer NOT NULL,
  "patient_id" integer NOT NULL,
  "started_at" timestamp with time zone NOT NULL,
  "ended_at" timestamp with time zone NOT NULL,
  "status" varchar(20) DEFAULT 'DRAFT' NOT NULL,
  "received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_resource_id_resources_id_fk"
    FOREIGN KEY ("resource_id") REFERENCES "public"."resources"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_patient_id_patients_id_fk"
    FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "usage_events_event_id_unique" ON "usage_events" USING btree ("event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "usage_events_status_received_at_idx" ON "usage_events" USING btree ("status", "received_at");
