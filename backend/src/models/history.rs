use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Default, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum HistoryOrder {
    #[default]
    Newest,
    FileName,
}

#[derive(FromRow, Serialize)]
pub(crate) struct HistoryEvent {
    pub(crate) id: i64,
    operation: String,
    track_id: Option<Uuid>,
    file_name: Option<String>,
    size_bytes: Option<i32>,
    error: Option<String>,
    created_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub(crate) struct HistoryPage {
    pub(crate) events: Vec<HistoryEvent>,
    pub(crate) next_before: Option<i64>,
}
