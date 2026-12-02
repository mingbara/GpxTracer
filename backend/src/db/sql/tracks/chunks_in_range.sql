SELECT segment_no, first_point, kind, points
FROM track_chunks WHERE track_id = $1
  AND recorded_hour >= date_trunc('hour', $2::timestamptz, 'UTC')
  AND recorded_hour < $3 AND first_time < $3 AND last_time >= $2
ORDER BY segment_no, first_point
