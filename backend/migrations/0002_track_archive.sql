CREATE TABLE track_chunks (
    track_id UUID NOT NULL REFERENCES tracks (id) ON DELETE CASCADE,
    segment_no INTEGER NOT NULL,
    first_point INTEGER NOT NULL,
    kind TEXT NOT NULL,
    recorded_hour TIMESTAMPTZ,
    first_time TIMESTAMPTZ,
    last_time TIMESTAMPTZ,
    points JSONB NOT NULL,
    PRIMARY KEY (track_id, segment_no, first_point)
);

CREATE INDEX track_chunks_hour_idx
    ON track_chunks (recorded_hour, track_id) INCLUDE (first_time, last_time)
    WHERE recorded_hour IS NOT NULL;

CREATE INDEX track_chunks_track_hour_idx
    ON track_chunks (track_id, recorded_hour)
    WHERE recorded_hour IS NOT NULL;

CREATE INDEX tracks_undated_idx ON tracks (imported_at DESC, id DESC)
    WHERE started_at IS NULL;

CREATE TABLE track_hours (
    recorded_hour TIMESTAMPTZ PRIMARY KEY,
    first_time TIMESTAMPTZ NOT NULL,
    last_time TIMESTAMPTZ NOT NULL
);

-- Store consecutive runs in file order. Subdividing the hour also limits the
-- size of each JSON value when a recorder samples many times per second.
CREATE FUNCTION store_track_chunks(file_id UUID, geometry JSONB) RETURNS void
LANGUAGE sql AS $$
    WITH points AS (
        SELECT segment.ordinality AS segment_no, segment.value->>'kind' AS kind,
               point.ordinality AS point_no, point.value AS point,
               (point.value->>'time')::timestamptz AS recorded_at
        FROM jsonb_array_elements(geometry) WITH ORDINALITY AS segment
        CROSS JOIN LATERAL jsonb_array_elements(segment.value->'points')
            WITH ORDINALITY AS point
    ), hours AS (
        SELECT *, date_trunc('hour', recorded_at, 'UTC') AS recorded_hour
        FROM points
    ), runs AS (
        SELECT *, point_no - row_number() OVER (
                   PARTITION BY segment_no, recorded_hour ORDER BY point_no
               ) AS run,
               (point_no - 1) / 2048 AS block
        FROM hours
    ), chunks AS (
        INSERT INTO track_chunks
            (track_id, segment_no, first_point, kind, recorded_hour, first_time, last_time, points)
        SELECT file_id, segment_no, min(point_no), kind, recorded_hour, min(recorded_at),
               max(recorded_at), jsonb_agg(point ORDER BY point_no)
        FROM runs
        GROUP BY segment_no, kind, recorded_hour, run, block
        RETURNING recorded_hour, first_time, last_time
    )
    INSERT INTO track_hours (recorded_hour, first_time, last_time)
    SELECT recorded_hour, min(first_time), max(last_time)
    FROM chunks WHERE recorded_hour IS NOT NULL
    GROUP BY recorded_hour
    ORDER BY recorded_hour
    ON CONFLICT (recorded_hour) DO UPDATE
       SET first_time = least(track_hours.first_time, excluded.first_time),
           last_time = greatest(track_hours.last_time, excluded.last_time)
    WHERE excluded.first_time < track_hours.first_time
       OR excluded.last_time > track_hours.last_time;
$$;

DO $$
DECLARE
    existing RECORD;
BEGIN
    FOR existing IN SELECT id, geometry FROM tracks LOOP
        PERFORM store_track_chunks(existing.id, existing.geometry);
    END LOOP;
END;
$$;

ALTER TABLE tracks DROP COLUMN geometry;
