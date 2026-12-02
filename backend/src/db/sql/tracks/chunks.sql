SELECT segment_no, first_point, kind, points
FROM track_chunks WHERE track_id = $1 ORDER BY segment_no, first_point
