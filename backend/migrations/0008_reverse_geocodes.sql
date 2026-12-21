CREATE TABLE reverse_geocodes (
    latitude_cell INTEGER NOT NULL,
    longitude_cell INTEGER NOT NULL,
    available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved BOOLEAN NOT NULL DEFAULT FALSE,
    label TEXT,
    PRIMARY KEY (latitude_cell, longitude_cell)
);

CREATE INDEX reverse_geocodes_pending_idx
    ON reverse_geocodes (available_at, latitude_cell, longitude_cell)
    WHERE NOT resolved;
