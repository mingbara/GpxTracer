SELECT count(DISTINCT track_id) AS track_count, coalesce(sum(point_count), 0) AS point_count
FROM track_chunks
WHERE recorded_hour >= date_trunc('hour', $1::timestamptz, 'UTC')
  AND recorded_hour < $2
  AND first_time < $2
  AND last_time >= $1
