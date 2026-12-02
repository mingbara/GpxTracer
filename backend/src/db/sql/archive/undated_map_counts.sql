SELECT count(DISTINCT c.track_id) AS track_count, coalesce(sum(c.point_count), 0) AS point_count
FROM tracks AS t
JOIN track_chunks AS c ON c.track_id = t.id
WHERE t.started_at IS NULL
