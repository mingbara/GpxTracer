SELECT (SELECT count(*) FROM tracks),
       (SELECT count(*) FROM track_chunks),
       (SELECT count(*) FROM track_hours),
       (SELECT count(*) FROM gpx_history);
