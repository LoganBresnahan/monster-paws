CREATE INDEX "animals_zip5_idx" ON "animals" USING btree (left("postal_code", 5));--> statement-breakpoint
-- Postgres gathers statistics on an expression only when the table is analyzed, and without them the planner
-- guesses thousands of rows per zip and keeps walking by date (ADR-0015 as amended 2026-12-07, third).
ANALYZE "animals";
