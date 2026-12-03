pub(crate) mod archive;
pub(crate) mod history;
pub(crate) mod places;
pub(crate) mod tracks;

use axum::{extract::State, http::StatusCode};
use sqlx::PgPool;

use crate::{db, error::ApiError};

pub(crate) async fn health(State(pool): State<PgPool>) -> Result<StatusCode, ApiError> {
    db::ping(&pool).await?;
    Ok(StatusCode::NO_CONTENT)
}
