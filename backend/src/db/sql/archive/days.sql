SELECT (first_time AT TIME ZONE $1)::date AS day FROM track_hours
UNION
SELECT (last_time AT TIME ZONE $1)::date FROM track_hours
ORDER BY day DESC
