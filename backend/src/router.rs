use axum::{
    Router,
    extract::DefaultBodyLimit,
    routing::{get, post},
};
use sqlx::PgPool;
use tower_http::trace::TraceLayer;

use crate::handlers::{archive, health, history, places, tracks};

pub fn build_router(pool: PgPool) -> Router {
    Router::new()
        .route("/api/health", get(health))
        .route("/api/tracks", get(tracks::list).post(tracks::import))
        .route(
            "/api/tracks/{id}",
            get(tracks::detail).delete(tracks::delete),
        )
        .route("/api/tracks/{id}/summary", get(tracks::summary))
        .route("/api/archive/days", get(archive::days))
        .route("/api/archive/timeline", get(archive::timeline))
        .route("/api/archive/journey", get(archive::journey))
        .route("/api/archive/replay", get(archive::replay))
        .route("/api/archive/insights", get(archive::insights))
        .route("/api/archive/map", get(archive::map))
        .route("/api/archive/tracks", get(archive::tracks))
        .route("/api/tracks/{id}/gpx", post(tracks::export))
        .route("/api/history", get(history::list))
        .route("/api/places", post(places::save_name))
        .layer(DefaultBodyLimit::max(tracks::MAX_FILE_BYTES + 64 * 1024))
        .layer(TraceLayer::new_for_http())
        .with_state(pool)
}
