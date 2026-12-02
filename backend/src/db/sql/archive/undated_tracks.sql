SELECT id, file_name, name, size_bytes, point_count, distance_m, ascent_m,
       started_at, ended_at, imported_at
FROM tracks WHERE started_at IS NULL
  AND ($1::uuid IS NULL OR (imported_at, id) <
      (SELECT imported_at, id FROM tracks WHERE id = $1))
ORDER BY imported_at DESC, id DESC LIMIT $2
