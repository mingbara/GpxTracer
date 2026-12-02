SELECT c.track_id, c.segment_no, c.first_point, c.kind, c.point_count,
       TRUE AS complete,
       CASE WHEN $1 THEN coalesce(c.overview, c.points) ELSE c.points END AS points
FROM tracks AS t
JOIN track_chunks AS c ON c.track_id = t.id
WHERE t.started_at IS NULL
ORDER BY c.track_id, c.segment_no, c.first_point
