use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode, header},
};
use serde_json::json;
use sqlx::PgPool;

use super::{get_json, import, read_json, send};

const GPX: &[u8] = concat!(
    "\u{feff}<?xml version=\"1.0\" encoding=\"UTF-8\"?>\r\n",
    "<gpx version=\"1.1\" creator=\"test\" xmlns=\"http://www.topografix.com/GPX/1/1\">\r\n",
    "<wpt lat=\"25.03\" lon=\"121.56\"><time>2026-11-12T08:30:00+08:00</time></wpt>\r\n",
    "</gpx>\r\n",
)
.as_bytes();

pub(super) async fn imports_and_exports_the_exact_gpx_and_records_both_operations(app: &Router) {
    let file_name = "臺北.gpx";
    let imported = read_json(import(app, file_name, GPX).await, StatusCode::CREATED).await;
    let id = imported["id"].as_str().unwrap();
    assert_eq!(imported["file_name"], file_name);
    assert_eq!(imported["point_count"], 1);

    let request = Request::post(format!("/api/tracks/{id}/gpx"))
        .body(Body::empty())
        .unwrap();
    let response = send(app, request).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CONTENT_TYPE],
        "application/gpx+xml"
    );
    assert_eq!(
        response.headers()[header::CONTENT_DISPOSITION],
        "attachment; filename=\"track.gpx\"; filename*=UTF-8''%E8%87%BA%E5%8C%97.gpx"
    );
    assert_eq!(
        to_bytes(response.into_body(), usize::MAX)
            .await
            .unwrap()
            .as_ref(),
        GPX
    );

    let history = get_json(app, "/api/history").await;
    let events = history["events"].as_array().unwrap();
    assert_eq!(events.len(), 2);
    for (event, operation) in events.iter().zip(["export", "import"]) {
        assert_eq!(event["operation"], operation);
        assert_eq!(event["track_id"], id);
        assert_eq!(event["file_name"], file_name);
        assert_eq!(event["size_bytes"], GPX.len());
        assert!(event["error"].is_null());
    }
}

pub(super) async fn rolls_back_the_file_and_date_indexes_if_the_history_write_fails(
    app: &Router,
    pool: &PgPool,
) {
    sqlx::query(include_str!("fixtures/reject_import.sql"))
        .execute(pool)
        .await
        .unwrap();

    let error = read_json(
        import(app, "rollback.gpx", GPX).await,
        StatusCode::INTERNAL_SERVER_ERROR,
    )
    .await;
    assert_eq!(error["message"], "伺服器暫時無法完成操作，請稍後重試。");

    let counts: (i64, i64, i64, i64) = sqlx::query_as(include_str!("fixtures/archive_counts.sql"))
        .fetch_one(pool)
        .await
        .unwrap();
    assert_eq!(counts, (0, 0, 0, 0), "track, chunks, hours, history");
    assert_eq!(get_json(app, "/api/tracks").await, json!([]));
    assert_eq!(
        get_json(app, "/api/archive/days").await,
        json!({ "days": [], "has_undated": false })
    );

    sqlx::query(include_str!("fixtures/restore_import.sql"))
        .execute(pool)
        .await
        .unwrap();
}
