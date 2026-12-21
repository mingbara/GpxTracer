use axum::{Extension, Json, extract::State, http::StatusCode};
use serde::Deserialize;
use sqlx::PgPool;

use crate::{
    error::ApiError,
    models::{
        geocoding::{LookupResult, ReverseLookup},
        place::Place,
    },
    services,
};

const MAX_LOOKUP_POSITIONS: usize = 128;

#[derive(Deserialize)]
pub(crate) struct PlaceName {
    position: [f64; 2],
    name: String,
}

pub(crate) async fn save_name(
    State(pool): State<PgPool>,
    Json(request): Json<PlaceName>,
) -> Result<Json<Place>, ApiError> {
    if !valid_position(request.position) {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "請提供有效的地點座標。",
        ));
    }

    let name = request.name.trim();
    if !(1..=120).contains(&name.chars().count()) {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "地點名稱須為 1 至 120 個字元。",
        ));
    }

    Ok(Json(
        services::places::name_at(&pool, request.position, name).await?,
    ))
}

pub(crate) async fn reverse(
    State(pool): State<PgPool>,
    enabled: Option<Extension<services::geocoding::Enabled>>,
    Json(request): Json<ReverseLookup>,
) -> Result<Json<Vec<LookupResult>>, ApiError> {
    let size = request.positions.len();
    if size > MAX_LOOKUP_POSITIONS || !request.positions.iter().copied().all(valid_position) {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "請提供至多 128 組有效的地點座標。",
        ));
    }
    if enabled.is_none() || size == 0 {
        return Ok(Json(vec![LookupResult::default(); size]));
    }
    Ok(Json(
        services::geocoding::labels(&pool, request.positions).await?,
    ))
}

fn valid_position([latitude, longitude]: [f64; 2]) -> bool {
    (-90.0..=90.0).contains(&latitude) && (-180.0..=180.0).contains(&longitude)
}
