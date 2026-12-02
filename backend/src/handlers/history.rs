use axum::{
    Json,
    extract::{Query, State},
};
use serde::Deserialize;
use sqlx::PgPool;

use crate::{db, error::ApiError, models::history::HistoryPage};

const PAGE_SIZE: usize = 30;

#[derive(Deserialize)]
pub(crate) struct HistoryQuery {
    before: Option<i64>,
    file_name: Option<String>,
}

pub(crate) async fn list(
    State(pool): State<PgPool>,
    Query(query): Query<HistoryQuery>,
) -> Result<Json<HistoryPage>, ApiError> {
    let before = query.before.unwrap_or(i64::MAX);
    let file_name = query
        .file_name
        .as_deref()
        .map(str::trim)
        .filter(|name| !name.is_empty());
    let mut events = db::history::list(&pool, before, PAGE_SIZE as i64 + 1, file_name).await?;
    let next_before = if events.len() > PAGE_SIZE {
        events.pop();
        events.last().map(|event| event.id)
    } else {
        None
    };

    Ok(Json(HistoryPage {
        events,
        next_before,
    }))
}
