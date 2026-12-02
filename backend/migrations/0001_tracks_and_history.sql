CREATE TABLE tracks (
    id UUID PRIMARY KEY,
    file_name TEXT NOT NULL,
    name TEXT NOT NULL,
    original_gpx BYTEA NOT NULL,
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
    geometry JSONB NOT NULL,
    point_count INTEGER NOT NULL CHECK (point_count > 0),
    distance_m DOUBLE PRECISION NOT NULL CHECK (distance_m >= 0),
    ascent_m DOUBLE PRECISION CHECK (ascent_m >= 0),
    started_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX tracks_imported_at_idx ON tracks (imported_at DESC, id DESC);

CREATE TABLE gpx_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    operation TEXT NOT NULL CHECK (operation IN ('import', 'export')),
    track_id UUID REFERENCES tracks (id),
    file_name TEXT,
    size_bytes INTEGER CHECK (size_bytes >= 0),
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (error IS NOT NULL OR (track_id IS NOT NULL AND file_name IS NOT NULL AND size_bytes > 0))
);
