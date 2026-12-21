INSERT INTO places (id, name, latitude, longitude)
VALUES ($1, $2, $3, $4)
RETURNING id, name, latitude, longitude;
