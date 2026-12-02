use sqlx::{PgExecutor, PgPool};
use uuid::Uuid;

use crate::models::history::{HistoryEvent, HistoryOrder};

pub(crate) async fn list(
    pool: &PgPool,
    before: Option<i64>,
    limit: i64,
    file_name: Option<&str>,
    order: HistoryOrder,
    exact: bool,
) -> Result<Vec<HistoryEvent>, sqlx::Error> {
    match order {
        HistoryOrder::Newest => {
            sqlx::query_as(include_str!("sql/history/list.sql")).bind(before.unwrap_or(i64::MAX))
        }
        HistoryOrder::FileName => {
            sqlx::query_as(include_str!("sql/history/list_by_name.sql")).bind(before)
        }
    }
    .bind(limit)
    .bind(file_name)
    .bind(exact)
    .fetch_all(pool)
    .await
}

pub(super) async fn record_success<'e>(
    executor: impl PgExecutor<'e>,
    operation: &'e str,
    track_id: Option<Uuid>,
    file_name: &'e str,
    size_bytes: i32,
) -> Result<(), sqlx::Error> {
    sqlx::query(include_str!("sql/history/record_success.sql"))
        .bind(operation)
        .bind(track_id)
        .bind(file_name)
        .bind(size_bytes)
        .execute(executor)
        .await?;
    Ok(())
}

pub(crate) async fn record_failure<'e>(
    executor: impl PgExecutor<'e>,
    operation: &'e str,
    file_name: Option<&'e str>,
    message: &'e str,
) -> Result<(), sqlx::Error> {
    sqlx::query(include_str!("sql/history/record_failure.sql"))
        .bind(operation)
        .bind(file_name)
        .bind(message)
        .execute(executor)
        .await?;
    Ok(())
}
