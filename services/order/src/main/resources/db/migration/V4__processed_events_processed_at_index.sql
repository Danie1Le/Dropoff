-- The hourly cleanup (#238) deletes the rows processed more than 14 days ago, oldest first. Without this index every
-- batch would scan the whole table. Rows arrive in time order, so an insert only appends to the end of the index.
CREATE INDEX processed_events_processed_at_idx ON processed_events (processed_at);
