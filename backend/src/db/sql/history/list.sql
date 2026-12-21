SELECT id, operation, track_id, file_name, size_bytes, error, created_at
FROM gpx_history
WHERE id < $1
  AND ($3::text IS NULL OR CASE WHEN $4 THEN file_name = $3
       ELSE strpos(lower(file_name), lower($3)) > 0 END)
ORDER BY id DESC
LIMIT $2;
