SELECT track_id, segment_no, first_point, kind, point_count,
       (first_time >= $1 AND last_time < $2) AS complete,
       CASE WHEN $3 AND first_time >= $1 AND last_time < $2 THEN coalesce(overview, points)
            ELSE points END AS points
FROM track_chunks
WHERE recorded_hour >= date_trunc('hour', $1::timestamptz, 'UTC')
  AND recorded_hour < $2
  AND first_time < $2
  AND last_time >= $1
ORDER BY track_id, segment_no, first_point
