SELECT file_name, size_bytes, original_gpx FROM tracks WHERE id = $1 FOR KEY SHARE;
