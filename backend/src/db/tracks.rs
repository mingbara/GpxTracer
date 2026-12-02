use chrono::{DateTime, Utc};
use sqlx::{PgPool, types::Json};
use uuid::Uuid;

use crate::models::{
    archive::TimeRange,
    geometry::{ParsedGpx, TrackChunk},
    track::{StoredGpx, TrackSummary},
};

use super::history;

pub(crate) async fn list(pool: &PgPool) -> Result<Vec<TrackSummary>, sqlx::Error> {
    sqlx::query_as(include_str!("sql/tracks/list.sql"))
        .fetch_all(pool)
        .await
}

pub(crate) async fn summary(pool: &PgPool, id: Uuid) -> Result<Option<TrackSummary>, sqlx::Error> {
    sqlx::query_as(include_str!("sql/tracks/summary.sql"))
        .bind(id)
        .fetch_optional(pool)
        .await
}

pub(crate) async fn chunks(
    pool: &PgPool,
    id: Uuid,
    range: Option<TimeRange>,
) -> Result<Vec<TrackChunk>, sqlx::Error> {
    match range {
        Some(range) => {
            sqlx::query_as(include_str!("sql/tracks/chunks_in_range.sql"))
                .bind(id)
                .bind(range.start)
                .bind(range.end)
                .fetch_all(pool)
                .await
        }
        None => {
            sqlx::query_as(include_str!("sql/tracks/chunks.sql"))
                .bind(id)
                .fetch_all(pool)
                .await
        }
    }
}

pub(crate) async fn insert(
    pool: &PgPool,
    file_name: &str,
    name: &str,
    bytes: &[u8],
    gpx: &ParsedGpx,
) -> Result<TrackSummary, sqlx::Error> {
    let id = Uuid::new_v4();
    let size = bytes.len() as i32;
    let mut transaction = pool.begin().await?;
    let track = sqlx::query_as(include_str!("sql/tracks/insert.sql"))
        .bind(id)
        .bind(file_name)
        .bind(name)
        .bind(bytes)
        .bind(size)
        .bind(gpx.point_count)
        .bind(gpx.distance_m)
        .bind(gpx.ascent_m)
        .bind(gpx.started_at)
        .bind(gpx.ended_at)
        .fetch_one(&mut *transaction)
        .await?;

    sqlx::query(include_str!("sql/tracks/store_chunks.sql"))
        .bind(id)
        .bind(Json(&gpx.segments))
        .execute(&mut *transaction)
        .await?;
    sqlx::query(include_str!("sql/tracks/store_distances.sql"))
        .bind(id)
        .execute(&mut *transaction)
        .await?;

    history::record_success(&mut *transaction, "import", Some(id), file_name, size).await?;
    transaction.commit().await?;
    Ok(track)
}

pub(crate) async fn export(
    pool: &PgPool,
    id: Uuid,
    not_found_message: &str,
) -> Result<Option<StoredGpx>, sqlx::Error> {
    let mut transaction = pool.begin().await?;
    let file: Option<StoredGpx> = sqlx::query_as(include_str!("sql/tracks/export.sql"))
        .bind(id)
        .fetch_optional(&mut *transaction)
        .await?;

    match &file {
        Some(file) => {
            history::record_success(
                &mut *transaction,
                "export",
                Some(id),
                &file.file_name,
                file.size_bytes,
            )
            .await?;
        }
        None => {
            history::record_failure(&mut *transaction, "export", None, not_found_message).await?;
        }
    }

    transaction.commit().await?;
    Ok(file)
}

pub(crate) async fn delete(pool: &PgPool, id: Uuid) -> Result<bool, sqlx::Error> {
    let mut transaction = pool.begin().await?;
    let file: Option<(String, i32)> =
        sqlx::query_as(include_str!("sql/tracks/lock_for_delete.sql"))
            .bind(id)
            .fetch_optional(&mut *transaction)
            .await?;
    let Some((file_name, size)) = file else {
        transaction.rollback().await?;
        return Ok(false);
    };

    // Imports update these same rows in hour order. Hold the locks through the rebuild.
    let hours: Vec<DateTime<Utc>> =
        sqlx::query_scalar(include_str!("sql/tracks/lock_affected_hours.sql"))
            .bind(id)
            .fetch_all(&mut *transaction)
            .await?;
    sqlx::query(include_str!("sql/tracks/delete.sql"))
        .bind(id)
        .execute(&mut *transaction)
        .await?;

    if !hours.is_empty() {
        sqlx::query(include_str!("sql/archive/rebuild_hours.sql"))
            .bind(&hours)
            .execute(&mut *transaction)
            .await?;
    }

    history::record_success(&mut *transaction, "delete", None, &file_name, size).await?;
    transaction.commit().await?;
    Ok(true)
}
