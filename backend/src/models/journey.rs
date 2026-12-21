use chrono::{DateTime, Utc};
use serde::Serialize;
use uuid::Uuid;

use super::place::Place;

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum JourneyKind {
    Stay,
    Move,
    Observation,
}

#[derive(Serialize)]
pub(crate) struct JourneyEntry {
    pub(crate) kind: JourneyKind,
    pub(crate) track_id: Uuid,
    pub(crate) started_at: DateTime<Utc>,
    pub(crate) ended_at: DateTime<Utc>,
    pub(crate) point_count: usize,
    pub(crate) distance_m: f64,
    pub(crate) position: [f64; 2],
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub(crate) path: Vec<[f64; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) place: Option<Place>,
}

#[derive(Default, Serialize)]
pub(crate) struct DayJourney {
    pub(crate) entries: Vec<JourneyEntry>,
    pub(crate) stay_count: usize,
    pub(crate) distance_m: f64,
    pub(crate) moving_seconds: i64,
}
