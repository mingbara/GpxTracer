use axum::{Json, extract::State, http::StatusCode};
use serde::Deserialize;
use sqlx::PgPool;

use crate::{error::ApiError, models::place::Place, services};

#[derive(Deserialize)]
pub(crate) struct PlaceName {
    position: [f64; 2],
    name: String,
}

pub(crate) async fn save_name(
    State(pool): State<PgPool>,
    Json(request): Json<PlaceName>,
) -> Result<Json<Place>, ApiError> {
    let [latitude, longitude] = request.position;
    if !(-90.0..=90.0).contains(&latitude) || !(-180.0..=180.0).contains(&longitude) {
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
