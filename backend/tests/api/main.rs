mod archive;
mod database;
mod deletion;
mod geocoding;
mod history;
mod insights;
mod journey;
mod places;
mod replay;
mod tracks;

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode, header},
    response::Response,
};
use gpx_tracer::build_router;
use serde_json::Value;
use tower::ServiceExt;

use database::TestDatabase;

#[tokio::test]
async fn postgres_api() {
    let database = TestDatabase::start().await;
    let app = build_router(database.pool.clone());

    tracks::imports_and_exports_the_exact_gpx_and_records_both_operations(&app).await;
    database.clear_data().await;
    archive::includes_both_local_dates_and_maps_tracks_from_every_page(&app).await;
    database.clear_data().await;
    tracks::rolls_back_the_file_and_date_indexes_if_the_history_write_fails(&app, &database.pool)
        .await;
    database.clear_data().await;
    deletion::deletes_the_selected_import_and_preserves_history(&app).await;
    database.clear_data().await;
    insights::measures_timed_legs_and_local_days_across_chunks(&app).await;
    database.clear_data().await;
    history::orders_file_names_across_history_pages(&app).await;
    database.clear_data().await;
    journey::shows_stays_moves_and_observations_without_bridging_gaps(&app).await;
    database.clear_data().await;
    places::resolves_named_places_across_days_and_source_files(&app).await;
    database.clear_data().await;
    replay::clips_replay_to_the_day_and_preserves_gaps(&app).await;
    database.clear_data().await;
    geocoding::queues_and_caches_photon_lookups(&app, &database.pool).await;
}

async fn send(app: &Router, request: Request<Body>) -> Response {
    app.clone().oneshot(request).await.unwrap()
}

async fn get_json(app: &Router, path: &str) -> Value {
    let request = Request::get(path).body(Body::empty()).unwrap();
    read_json(send(app, request).await, StatusCode::OK).await
}

async fn read_json(response: Response, status: StatusCode) -> Value {
    let (parts, body) = response.into_parts();
    let bytes = to_bytes(body, usize::MAX).await.unwrap();
    assert_eq!(
        parts.status,
        status,
        "unexpected response: {}",
        String::from_utf8_lossy(&bytes)
    );
    serde_json::from_slice(&bytes).unwrap()
}

async fn import(app: &Router, file_name: &str, bytes: &[u8]) -> Response {
    const BOUNDARY: &str = "gpx-tracer-test-multipart";
    let mut body = format!(
        "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{file_name}\"\r\nContent-Type: application/gpx+xml\r\n\r\n"
    )
    .into_bytes();
    body.extend_from_slice(bytes);
    body.extend_from_slice(format!("\r\n--{BOUNDARY}--\r\n").as_bytes());
    let request = Request::post("/api/tracks")
        .header(
            header::CONTENT_TYPE,
            format!("multipart/form-data; boundary={BOUNDARY}"),
        )
        .body(Body::from(body))
        .unwrap();
    send(app, request).await
}
