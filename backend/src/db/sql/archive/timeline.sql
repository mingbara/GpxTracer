WITH chunks AS MATERIALIZED (
    SELECT track_id, segment_no, first_point, point_count,
           CASE
               WHEN first_time >= $1 AND last_time < $2
                AND (first_time AT TIME ZONE $3)::date = (last_time AT TIME ZONE $3)::date
               THEN (first_time AT TIME ZONE $3)::date
           END AS day
    FROM track_chunks
    WHERE recorded_hour >= date_trunc('hour', $1::timestamptz, 'UTC')
      AND recorded_hour < $2
      AND first_time < $2
      AND last_time >= $1
), daily_points AS (
    SELECT track_id, day, point_count
    FROM chunks
    WHERE day IS NOT NULL

    UNION ALL

    SELECT chunk.track_id, (sample.recorded_at AT TIME ZONE $3)::date, 1
    FROM chunks AS chunk
    JOIN track_chunks AS stored USING (track_id, segment_no, first_point)
    CROSS JOIN LATERAL jsonb_array_elements(stored.points) AS point(value)
    CROSS JOIN LATERAL (
        SELECT (point.value->>'time')::timestamptz AS recorded_at
    ) AS sample
    WHERE chunk.day IS NULL
      AND sample.recorded_at >= $1
      AND sample.recorded_at < $2
)
SELECT day, count(DISTINCT track_id) AS track_count, sum(point_count) AS point_count
FROM daily_points
GROUP BY day
ORDER BY day DESC;
