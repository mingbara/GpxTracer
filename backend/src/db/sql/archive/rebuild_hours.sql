WITH remaining AS (
    SELECT affected.recorded_hour, min(chunk.first_time) AS first_time,
           max(chunk.last_time) AS last_time
    FROM unnest($1::timestamptz[]) AS affected(recorded_hour)
    LEFT JOIN track_chunks AS chunk USING (recorded_hour)
    GROUP BY affected.recorded_hour
)
MERGE INTO track_hours AS rollup
USING remaining ON rollup.recorded_hour = remaining.recorded_hour
WHEN MATCHED AND remaining.first_time IS NULL THEN DELETE
WHEN MATCHED THEN UPDATE SET first_time = remaining.first_time, last_time = remaining.last_time;
