use chrono::NaiveDate;
use futures_util::Stream;
use sqlx::{FromRow, PgConnection, PgPool, Postgres, Transaction};
use uuid::Uuid;

use crate::models::{
    archive::{InsightDay, TimeRange, TimelineDay},
    geometry::TrackChunk,
    track::TrackSummary,
};

#[derive(FromRow)]
pub(crate) struct MapCounts {
    pub(crate) track_count: i64,
    pub(crate) point_count: i64,
}

#[derive(FromRow)]
pub(crate) struct MapChunk {
    pub(crate) track_id: Uuid,
    #[sqlx(flatten)]
    pub(crate) chunk: TrackChunk,
    pub(crate) point_count: i32,
    pub(crate) complete: bool,
}

pub(crate) async fn known_timezone(pool: &PgPool, zone: &str) -> Result<bool, sqlx::Error> {
    let result = sqlx::query_scalar(include_str!("sql/archive/known_timezone.sql"))
        .bind(zone)
        .fetch_one(pool)
        .await;
    match result {
        Err(sqlx::Error::Database(error)) if error.code().as_deref() == Some("22023") => Ok(false),
        result => result,
    }
}

pub(crate) async fn days(pool: &PgPool, zone: &str) -> Result<Vec<NaiveDate>, sqlx::Error> {
    // An hour crossing local midnight may contain samples on both days.
    sqlx::query_scalar(include_str!("sql/archive/days.sql"))
        .bind(zone)
        .fetch_all(pool)
        .await
}

pub(crate) async fn has_undated(pool: &PgPool) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(include_str!("sql/archive/has_undated.sql"))
        .fetch_one(pool)
        .await
}

pub(crate) async fn timeline(
    pool: &PgPool,
    range: TimeRange,
    zone: &str,
) -> Result<Vec<TimelineDay>, sqlx::Error> {
    sqlx::query_as(include_str!("sql/archive/timeline.sql"))
        .bind(range.start)
        .bind(range.end)
        .bind(zone)
        .fetch_all(pool)
        .await
}

pub(crate) async fn insights(
    pool: &PgPool,
    range: TimeRange,
    zone: &str,
) -> Result<Vec<InsightDay>, sqlx::Error> {
    sqlx::query_as(include_str!("sql/archive/insights.sql"))
        .bind(range.start)
        .bind(range.end)
        .bind(zone)
        .fetch_all(pool)
        .await
}

pub(crate) async fn list(
    pool: &PgPool,
    range: Option<TimeRange>,
    before: Option<Uuid>,
    limit: i64,
) -> Result<Vec<TrackSummary>, sqlx::Error> {
    match range {
        Some(range) => {
            sqlx::query_as(include_str!("sql/archive/tracks_in_range.sql"))
                .bind(range.start)
                .bind(range.end)
                .bind(before)
                .bind(limit)
                .fetch_all(pool)
                .await
        }
        None => {
            sqlx::query_as(include_str!("sql/archive/undated_tracks.sql"))
                .bind(before)
                .bind(limit)
                .fetch_all(pool)
                .await
        }
    }
}

pub(crate) async fn begin_snapshot(
    pool: &PgPool,
) -> Result<Transaction<'static, Postgres>, sqlx::Error> {
    let mut transaction = pool.begin().await?;
    sqlx::query(include_str!("sql/archive/read_only_snapshot.sql"))
        .execute(&mut *transaction)
        .await?;
    Ok(transaction)
}

pub(crate) async fn map_counts(
    connection: &mut PgConnection,
    range: Option<TimeRange>,
) -> Result<MapCounts, sqlx::Error> {
    match range {
        Some(range) => {
            sqlx::query_as(include_str!("sql/archive/map_counts_in_range.sql"))
                .bind(range.start)
                .bind(range.end)
                .fetch_one(connection)
                .await
        }
        None => {
            sqlx::query_as(include_str!("sql/archive/undated_map_counts.sql"))
                .fetch_one(connection)
                .await
        }
    }
}

pub(crate) fn map_chunks(
    connection: &mut PgConnection,
    range: Option<TimeRange>,
    compact: bool,
) -> impl Stream<Item = Result<MapChunk, sqlx::Error>> + Unpin + '_ {
    match range {
        Some(range) => sqlx::query_as(include_str!("sql/archive/map_chunks_in_range.sql"))
            .bind(range.start)
            .bind(range.end)
            .bind(compact)
            .fetch(connection),
        None => sqlx::query_as(include_str!("sql/archive/undated_map_chunks.sql"))
            .bind(compact)
            .fetch(connection),
    }
}
