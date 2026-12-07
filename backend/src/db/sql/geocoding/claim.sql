WITH next_location AS (
    SELECT latitude_cell, longitude_cell
    FROM reverse_geocodes
    WHERE NOT resolved AND available_at <= now()
    ORDER BY available_at, latitude_cell, longitude_cell
    LIMIT 1
    FOR UPDATE SKIP LOCKED
)
UPDATE reverse_geocodes AS jobs
SET available_at = now() + interval '1 minute'
FROM next_location
WHERE (jobs.latitude_cell, jobs.longitude_cell) = (next_location.latitude_cell, next_location.longitude_cell)
RETURNING jobs.latitude_cell, jobs.longitude_cell, jobs.available_at
