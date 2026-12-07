UPDATE reverse_geocodes
SET resolved = TRUE, label = $4
WHERE latitude_cell = $1 AND longitude_cell = $2 AND available_at = $3
