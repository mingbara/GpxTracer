use axum::{
    Json,
    extract::{Query, State},
};
use serde::Deserialize;
use sqlx::PgPool;

use crate::{
    db,
    error::ApiError,
    models::history::{HistoryOrder, HistoryPage},
};

const PAGE_SIZE: usize = 30;

#[derive(Deserialize)]
pub(crate) struct HistoryQuery {
    before: Option<i64>,
    file_name: Option<String>,
    #[serde(default)]
    order: HistoryOrder,
    #[serde(default)]
    exact: bool,
}

pub(crate) async fn list(
    State(pool): State<PgPool>,
    Query(query): Query<HistoryQuery>,
) -> Result<Json<HistoryPage>, ApiError> {
    let file_name = query
        .file_name
        .as_deref()
        .map(|name| if query.exact { name } else { name.trim() })
        .filter(|name| !name.is_empty());
    let mut events = db::history::list(
        &pool,
        query.before,
        PAGE_SIZE as i64 + 1,
        file_name,
        query.order,
        query.exact,
    )
    .await?;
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
