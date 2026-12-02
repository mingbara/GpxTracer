-- Keep a small, ordered representation of dense chunks for archive-wide views.
CREATE FUNCTION gpx_chunk_overview(input_points JSONB) RETURNS JSONB
LANGUAGE sql IMMUTABLE STRICT AS $$
    WITH size AS MATERIALIZED (SELECT jsonb_array_length(input_points) AS total)
    SELECT CASE WHEN total > 48 THEN (
        SELECT jsonb_agg(point.value ORDER BY point.ordinality)
        FROM jsonb_array_elements(input_points) WITH ORDINALITY AS point
        WHERE point.ordinality = 1
           OR (point.ordinality - 1) * 47 / (total - 1)
            <> (point.ordinality - 2) * 47 / (total - 1)
    ) END FROM size;
$$;

ALTER TABLE track_chunks
    ADD COLUMN point_count INTEGER GENERATED ALWAYS AS (jsonb_array_length(points)) STORED,
    ADD COLUMN overview JSONB GENERATED ALWAYS AS (gpx_chunk_overview(points)) STORED;
