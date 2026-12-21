SELECT recorded_hour
FROM track_hours
WHERE recorded_hour IN (
    SELECT recorded_hour
    FROM track_chunks
    WHERE track_id = $1 AND recorded_hour IS NOT NULL
)
ORDER BY recorded_hour
FOR UPDATE;
