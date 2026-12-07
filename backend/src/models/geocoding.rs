use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
pub(crate) struct ReverseLookup {
    pub(crate) positions: Vec<[f64; 2]>,
}

#[derive(Clone, Default, Serialize)]
pub(crate) struct LookupResult {
    pub(crate) label: Option<String>,
    pub(crate) pending: bool,
}

#[derive(sqlx::FromRow)]
pub(crate) struct CachedLocation {
    pub(crate) latitude_cell: i32,
    pub(crate) longitude_cell: i32,
    pub(crate) label: Option<String>,
    pub(crate) resolved: bool,
}

#[derive(sqlx::FromRow)]
pub(crate) struct PendingLocation {
    pub(crate) latitude_cell: i32,
    pub(crate) longitude_cell: i32,
    pub(crate) available_at: DateTime<Utc>,
}
