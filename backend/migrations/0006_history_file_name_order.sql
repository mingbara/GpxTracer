-- Keep nameless events last and the newest events first within a name.
CREATE INDEX gpx_history_file_name_order_idx
    ON gpx_history ((file_name IS NULL), coalesce(lower(file_name), ''), (-id));
