INSERT INTO reverse_geocodes (latitude_cell, longitude_cell)
SELECT * FROM unnest($1::integer[], $2::integer[])
ON CONFLICT DO NOTHING
