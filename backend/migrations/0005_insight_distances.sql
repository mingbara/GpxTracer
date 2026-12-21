-- Keep the precomputed distance beside each timed chunk. Archive queries can
-- ignore raw coordinates unless the chunk crosses a date or range boundary.
CREATE TABLE track_chunk_distances (
    track_id UUID NOT NULL,
    segment_no INTEGER NOT NULL,
    first_point INTEGER NOT NULL,
    distance_m DOUBLE PRECISION NOT NULL CHECK (distance_m > 0),
    PRIMARY KEY (track_id, segment_no, first_point),
    FOREIGN KEY (track_id, segment_no, first_point)
        REFERENCES track_chunks (track_id, segment_no, first_point) ON DELETE CASCADE
);

CREATE FUNCTION gpx_distance_m(previous_point JSONB, current_point JSONB)
RETURNS DOUBLE PRECISION
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
    SELECT 2.0 * 6371000.0 * asin(sqrt(least(1.0, greatest(0.0,
        power(sin(radians((current_point->>'lat')::float8 - (previous_point->>'lat')::float8) / 2.0), 2)
        + cos(radians((previous_point->>'lat')::float8)) * cos(radians((current_point->>'lat')::float8))
        * power(sin(radians((current_point->>'lon')::float8 - (previous_point->>'lon')::float8) / 2.0), 2)
    ))));
$$;

-- Attribute each leg between timed points in a segment to its arrival sample.
-- A missing timestamp breaks a leg. Standalone waypoints have no distance.
CREATE FUNCTION gpx_sample_distances(input_points JSONB, previous_point JSONB, connected BOOLEAN)
RETURNS TABLE (recorded_at TIMESTAMPTZ, distance_m DOUBLE PRECISION)
LANGUAGE sql STABLE PARALLEL SAFE AS $$
    SELECT (point->>'time')::timestamptz,
           CASE WHEN connected AND prior->>'time' IS NOT NULL
                THEN gpx_distance_m(prior, point) ELSE 0.0 END
    FROM (
        SELECT value AS point,
               lag(value, 1, previous_point) OVER (ORDER BY ordinality) AS prior
        FROM jsonb_array_elements(input_points) WITH ORDINALITY
    ) AS samples
    WHERE point->>'time' IS NOT NULL;
$$;

CREATE FUNCTION store_track_chunk_distances(file_id UUID) RETURNS void
LANGUAGE sql AS $$
    WITH chunks AS (
        SELECT track_id, segment_no, first_point, recorded_hour, points,
               lag(points->-1) OVER (PARTITION BY segment_no ORDER BY first_point) AS previous_point
        FROM track_chunks
        WHERE track_id = file_id AND kind <> 'waypoint'
    )
    INSERT INTO track_chunk_distances (track_id, segment_no, first_point, distance_m)
    SELECT track_id, segment_no, first_point, totals.distance_m
    FROM chunks
    CROSS JOIN LATERAL (
        SELECT sum(sample.distance_m) AS distance_m
        FROM gpx_sample_distances(chunks.points, chunks.previous_point, true) AS sample
    ) AS totals
    WHERE recorded_hour IS NOT NULL AND totals.distance_m > 0;
$$;

DO $$
DECLARE
    existing UUID;
BEGIN
    FOR existing IN SELECT id FROM tracks LOOP
        PERFORM store_track_chunk_distances(existing);
    END LOOP;
END;
$$;
