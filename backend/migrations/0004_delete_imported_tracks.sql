ALTER TABLE gpx_history
    DROP CONSTRAINT gpx_history_track_id_fkey,
    DROP CONSTRAINT gpx_history_operation_check,
    DROP CONSTRAINT gpx_history_check,
    ADD CONSTRAINT gpx_history_track_id_fkey
        FOREIGN KEY (track_id) REFERENCES tracks (id) ON DELETE SET NULL,
    ADD CONSTRAINT gpx_history_operation_check CHECK (operation IN ('import', 'export', 'delete')),
    ADD CONSTRAINT gpx_history_result_check
        CHECK (error IS NOT NULL OR (file_name IS NOT NULL AND size_bytes > 0));

CREATE INDEX gpx_history_track_id_idx ON gpx_history (track_id) WHERE track_id IS NOT NULL;
