SELECT t.id, t.file_name, t.name, t.size_bytes, t.point_count, t.distance_m, t.ascent_m,
       t.started_at, t.ended_at, t.imported_at
FROM (
    SELECT DISTINCT track_id FROM track_chunks
    WHERE recorded_hour >= date_trunc('hour', $1::timestamptz, 'UTC')
      AND recorded_hour < $2 AND first_time < $2 AND last_time >= $1
) AS hits JOIN tracks AS t ON t.id = hits.track_id
LEFT JOIN tracks AS cursor ON cursor.id = $3
WHERE ($3::uuid IS NULL OR (t.imported_at, t.id) < (cursor.imported_at, cursor.id))
ORDER BY t.imported_at DESC, t.id DESC LIMIT $4
