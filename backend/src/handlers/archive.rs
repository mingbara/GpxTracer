use axum::{
    Json,
    extract::{Query, State},
    http::StatusCode,
};
use chrono::{DateTime, Duration, Utc};
use serde::Deserialize;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    db,
    error::ApiError,
    models::{
        archive::{ArchiveMap, Calendar, InsightDay, TimeRange, TimelineDay, TrackPage},
        journey::DayJourney,
        replay::ReplayDay,
    },
    services,
};

const PAGE_SIZE: usize = 30;

#[derive(Deserialize)]
pub(crate) struct CalendarQuery {
    #[serde(default = "utc")]
    tz: String,
}

fn utc() -> String {
    "UTC".into()
}

async fn validate_timezone(pool: &PgPool, zone: &str) -> Result<(), ApiError> {
    if !db::archive::known_timezone(pool, zone).await? {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "無法辨識所選時區。"));
    }
    Ok(())
}

pub(crate) async fn days(
    State(pool): State<PgPool>,
    Query(query): Query<CalendarQuery>,
) -> Result<Json<Calendar>, ApiError> {
    validate_timezone(&pool, &query.tz).await?;
    Ok(Json(Calendar {
        days: db::archive::days(&pool, &query.tz).await?,
        has_undated: db::archive::has_undated(&pool).await?,
    }))
}

#[derive(Default, Deserialize)]
pub(crate) struct RangeQuery {
    start: Option<DateTime<Utc>>,
    end: Option<DateTime<Utc>>,
}

impl RangeQuery {
    pub(super) fn time_range(&self) -> Result<Option<TimeRange>, ApiError> {
        match (self.start, self.end) {
            (None, None) => Ok(None),
            (Some(start), Some(end)) if end - start >= Duration::hours(1) => {
                Ok(Some(TimeRange { start, end }))
            }
            _ => Err(ApiError::new(
                StatusCode::BAD_REQUEST,
                "請提供有效的日期範圍。",
            )),
        }
    }
}

#[derive(Deserialize)]
pub(crate) struct DatedRangeQuery {
    #[serde(flatten)]
    range: RangeQuery,
    #[serde(default = "utc")]
    tz: String,
}

pub(crate) async fn timeline(
    State(pool): State<PgPool>,
    Query(query): Query<DatedRangeQuery>,
) -> Result<Json<Vec<TimelineDay>>, ApiError> {
    let range = query
        .range
        .time_range()?
        .ok_or_else(|| ApiError::new(StatusCode::BAD_REQUEST, "請提供時間軸的日期範圍。"))?;
    validate_timezone(&pool, &query.tz).await?;
    Ok(Json(db::archive::timeline(&pool, range, &query.tz).await?))
}

pub(crate) async fn insights(
    State(pool): State<PgPool>,
    Query(query): Query<DatedRangeQuery>,
) -> Result<Json<Vec<InsightDay>>, ApiError> {
    let range = query
        .range
        .time_range()?
        .ok_or_else(|| ApiError::new(StatusCode::BAD_REQUEST, "請提供洞察的日期範圍。"))?;
    validate_timezone(&pool, &query.tz).await?;
    Ok(Json(db::archive::insights(&pool, range, &query.tz).await?))
}

pub(crate) async fn journey(
    State(pool): State<PgPool>,
    Query(query): Query<RangeQuery>,
) -> Result<Json<DayJourney>, ApiError> {
    let range = query
        .time_range()?
        .filter(|range| range.end - range.start <= Duration::hours(48))
        .ok_or_else(|| ApiError::new(StatusCode::BAD_REQUEST, "請提供單日行程的日期範圍。"))?;
    Ok(Json(services::journey::day(&pool, range).await?))
}

pub(crate) async fn replay(
    State(pool): State<PgPool>,
    Query(query): Query<RangeQuery>,
) -> Result<Json<ReplayDay>, ApiError> {
    let range = query
        .time_range()?
        .filter(|range| range.end - range.start <= Duration::hours(48))
        .ok_or_else(|| ApiError::new(StatusCode::BAD_REQUEST, "請提供單日回放的日期範圍。"))?;
    Ok(Json(services::replay::day(&pool, range).await?))
}

#[derive(Deserialize)]
pub(crate) struct PageQuery {
    #[serde(flatten)]
    range: RangeQuery,
    before: Option<Uuid>,
}

pub(crate) async fn tracks(
    State(pool): State<PgPool>,
    Query(query): Query<PageQuery>,
) -> Result<Json<TrackPage>, ApiError> {
    let range = query.range.time_range()?;
    let mut tracks = db::archive::list(&pool, range, query.before, PAGE_SIZE as i64 + 1).await?;
    let next_before = if tracks.len() > PAGE_SIZE {
        tracks.pop();
        tracks.last().map(|track| track.id)
    } else {
        None
    };

    Ok(Json(TrackPage {
        tracks,
        next_before,
    }))
}

pub(crate) async fn map(
    State(pool): State<PgPool>,
    Query(query): Query<RangeQuery>,
) -> Result<Json<ArchiveMap>, ApiError> {
    let range = query.time_range()?;
    Ok(Json(services::archive::map(&pool, range).await?))
}
