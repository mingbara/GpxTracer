use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::FromRow;
use uuid::Uuid;

use super::geometry::Segment;

#[derive(FromRow, Serialize)]
pub(crate) struct TrackSummary {
    pub(crate) id: Uuid,
    file_name: String,
    name: String,
    size_bytes: i32,
    pub(crate) point_count: i32,
    pub(crate) distance_m: f64,
    pub(crate) ascent_m: Option<f64>,
    pub(crate) started_at: Option<DateTime<Utc>>,
    pub(crate) ended_at: Option<DateTime<Utc>>,
    imported_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub(crate) struct Track {
    #[serde(flatten)]
    pub(crate) summary: TrackSummary,
    pub(crate) segments: Vec<Segment>,
    pub(crate) sampled: bool,
}

#[derive(FromRow)]
pub(crate) struct StoredGpx {
    pub(crate) file_name: String,
    pub(crate) size_bytes: i32,
    pub(crate) original_gpx: Vec<u8>,
}
