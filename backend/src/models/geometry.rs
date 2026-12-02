use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum SegmentKind {
    Track,
    Route,
    Waypoint,
}

impl TryFrom<String> for SegmentKind {
    type Error = std::io::Error;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        match value.as_str() {
            "track" => Ok(Self::Track),
            "route" => Ok(Self::Route),
            "waypoint" => Ok(Self::Waypoint),
            _ => Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("unknown segment kind: {value}"),
            )),
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(crate) struct Point {
    pub(crate) lat: f64,
    pub(crate) lon: f64,
    pub(crate) elevation: Option<f64>,
    pub(crate) time: Option<DateTime<Utc>>,
}

#[derive(Debug, Deserialize, Serialize)]
pub(crate) struct Segment {
    pub(crate) kind: SegmentKind,
    pub(crate) points: Vec<Point>,
}

#[derive(Debug)]
pub(crate) struct ParsedGpx {
    pub(crate) name: Option<String>,
    pub(crate) segments: Vec<Segment>,
    pub(crate) point_count: i32,
    pub(crate) distance_m: f64,
    pub(crate) ascent_m: Option<f64>,
    pub(crate) started_at: Option<DateTime<Utc>>,
    pub(crate) ended_at: Option<DateTime<Utc>>,
}

#[derive(FromRow)]
pub(crate) struct TrackChunk {
    pub(crate) segment_no: i32,
    pub(crate) first_point: i32,
    #[sqlx(try_from = "String")]
    pub(crate) kind: SegmentKind,
    #[sqlx(json)]
    pub(crate) points: Vec<Point>,
}
