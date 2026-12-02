SELECT id, operation, track_id, file_name, size_bytes, error, created_at
FROM gpx_history WHERE id < $1 ORDER BY id DESC LIMIT $2
