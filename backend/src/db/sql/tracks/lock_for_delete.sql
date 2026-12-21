SELECT file_name, size_bytes
FROM tracks
WHERE id = $1
FOR UPDATE;
