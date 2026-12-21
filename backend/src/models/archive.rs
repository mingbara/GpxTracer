use chrono::{DateTime, NaiveDate, Utc};
use serde::Serialize;
use sqlx::FromRow;
use uuid::Uuid;

use super::{geometry::SegmentKind, track::TrackSummary};

#[derive(Clone, Copy)]
pub(crate) struct TimeRange {
    pub(crate) start: DateTime<Utc>,
    pub(crate) end: DateTime<Utc>,
}

#[derive(Serialize)]
pub(crate) struct Calendar {
    pub(crate) days: Vec<NaiveDate>,
    pub(crate) has_undated: bool,
}

#[derive(FromRow, Serialize)]
pub(crate) struct TimelineDay {
    day: NaiveDate,
    track_count: i64,
    point_count: i64,
}

#[derive(FromRow, Serialize)]
pub(crate) struct InsightDay {
    day: NaiveDate,
    point_count: i64,
    distance_m: f64,
}

#[derive(Serialize)]
pub(crate) struct TrackPage {
    pub(crate) tracks: Vec<TrackSummary>,
    pub(crate) next_before: Option<Uuid>,
}

#[derive(Serialize)]
pub(crate) struct MapSegment {
    pub(crate) kind: SegmentKind,
    pub(crate) points: Vec<[f64; 2]>,
}

#[derive(Serialize)]
pub(crate) struct MapTrack {
    pub(crate) id: Uuid,
    pub(crate) segments: Vec<MapSegment>,
}

#[derive(Default, Serialize)]
pub(crate) struct ArchiveMap {
    pub(crate) tracks: Vec<MapTrack>,
    pub(crate) sampled: bool,
}
