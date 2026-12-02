SELECT id, file_name, name, size_bytes, point_count, distance_m, ascent_m,
       started_at, ended_at, imported_at
FROM tracks ORDER BY imported_at DESC, id DESC
