WITH chunks AS MATERIALIZED (
    SELECT track_id, segment_no, first_point, kind, point_count,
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
), contributions AS (
    SELECT chunk.day, chunk.point_count, coalesce(metric.distance_m, 0) AS distance_m
    FROM chunks AS chunk
    LEFT JOIN track_chunk_distances AS metric USING (track_id, segment_no, first_point)
    WHERE chunk.day IS NOT NULL

    UNION ALL

    SELECT (sample.recorded_at AT TIME ZONE $3)::date, 1, sample.distance_m
    FROM chunks AS chunk
    JOIN track_chunks AS stored USING (track_id, segment_no, first_point)
    LEFT JOIN LATERAL (
        SELECT previous.points->-1 AS point
        FROM track_chunks AS previous
        WHERE previous.track_id = chunk.track_id AND previous.segment_no = chunk.segment_no
          AND previous.first_point < chunk.first_point AND chunk.kind <> 'waypoint'
        ORDER BY previous.first_point DESC
        LIMIT 1
    ) AS previous ON true
    CROSS JOIN LATERAL gpx_sample_distances(stored.points, previous.point, chunk.kind <> 'waypoint') AS sample
    WHERE chunk.day IS NULL
      AND sample.recorded_at >= $1
      AND sample.recorded_at < $2
)
SELECT day, sum(point_count) AS point_count, sum(distance_m) AS distance_m
FROM contributions
GROUP BY day
ORDER BY day;
