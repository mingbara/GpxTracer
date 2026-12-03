UPDATE places SET name = $2 WHERE id = $1
RETURNING id, name, latitude, longitude;
