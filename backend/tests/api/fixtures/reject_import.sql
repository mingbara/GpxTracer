ALTER TABLE gpx_history ADD CONSTRAINT reject_test_import
    CHECK (file_name IS DISTINCT FROM 'rollback.gpx');
