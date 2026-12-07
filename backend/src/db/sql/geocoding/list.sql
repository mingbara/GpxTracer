SELECT latitude_cell, longitude_cell, label, resolved
FROM unnest($1::integer[], $2::integer[]) AS requested(latitude_cell, longitude_cell)
JOIN reverse_geocodes USING (latitude_cell, longitude_cell)
