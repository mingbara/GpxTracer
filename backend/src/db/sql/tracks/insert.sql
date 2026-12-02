INSERT INTO tracks
    (id, file_name, name, original_gpx, size_bytes, point_count,
     distance_m, ascent_m, started_at, ended_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
RETURNING id, file_name, name, size_bytes, point_count, distance_m, ascent_m,
          started_at, ended_at, imported_at
