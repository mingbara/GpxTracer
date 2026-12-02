SELECT id, operation, track_id, file_name, size_bytes, error, created_at
FROM gpx_history
WHERE ($3::text IS NULL OR CASE WHEN $4 THEN file_name = $3
       ELSE strpos(lower(file_name), lower($3)) > 0 END)
  AND ($1::bigint IS NULL OR (file_name IS NULL, coalesce(lower(file_name), ''), -id) >
       (SELECT file_name IS NULL, coalesce(lower(file_name), ''), -id
        FROM gpx_history WHERE id = $1))
ORDER BY (file_name IS NULL), coalesce(lower(file_name), ''), -id
LIMIT $2;
