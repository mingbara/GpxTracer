use sqlx::PgPool;

use crate::models::geocoding::{CachedLocation, PendingLocation};

pub(crate) async fn enqueue(
    pool: &PgPool,
    latitudes: &[i32],
    longitudes: &[i32],
) -> Result<(), sqlx::Error> {
    sqlx::query(include_str!("sql/geocoding/enqueue.sql"))
        .bind(latitudes)
        .bind(longitudes)
        .execute(pool)
        .await?;
    Ok(())
}

pub(crate) async fn list(
    pool: &PgPool,
    latitudes: &[i32],
    longitudes: &[i32],
) -> Result<Vec<CachedLocation>, sqlx::Error> {
    sqlx::query_as(include_str!("sql/geocoding/list.sql"))
        .bind(latitudes)
        .bind(longitudes)
        .fetch_all(pool)
        .await
}

pub(crate) async fn claim(pool: &PgPool) -> Result<Option<PendingLocation>, sqlx::Error> {
    sqlx::query_as(include_str!("sql/geocoding/claim.sql"))
        .fetch_optional(pool)
        .await
}

pub(crate) async fn finish(
    pool: &PgPool,
    job: &PendingLocation,
    label: Option<&str>,
) -> Result<(), sqlx::Error> {
    sqlx::query(include_str!("sql/geocoding/finish.sql"))
        .bind(job.latitude_cell)
        .bind(job.longitude_cell)
        .bind(job.available_at)
        .bind(label)
        .execute(pool)
        .await?;
    Ok(())
}
