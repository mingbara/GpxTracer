use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode},
};
use serde_json::json;

use super::{get_json, import, read_json, send};

pub(super) async fn deletes_the_selected_import_and_preserves_history(app: &Router) {
    let file_name = "Walk%_.gpx";
    let removed = br#"<gpx>
        <wpt lat="25" lon="121"><time>2026-11-14T18:14:00Z</time></wpt>
        <wpt lat="26" lon="122"><time>2026-11-17T18:15:00Z</time></wpt>
    </gpx>"#;
    let surviving = br#"<gpx>
        <wpt lat="27" lon="123"><time>2026-11-14T18:16:00Z</time></wpt>
    </gpx>"#;

    let first = read_json(import(app, file_name, removed).await, StatusCode::CREATED).await;
    let first_id = first["id"].as_str().unwrap();
    let second = read_json(import(app, file_name, surviving).await, StatusCode::CREATED).await;
    let second_id = second["id"].as_str().unwrap();
    let unrelated = br#"<gpx><wpt lat="27" lon="123"/></gpx>"#;
    assert_eq!(
        import(app, "WalkAB.gpx", unrelated).await.status(),
        StatusCode::CREATED
    );

    let export = Request::post(format!("/api/tracks/{first_id}/gpx"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(app, export).await.status(), StatusCode::OK);

    let calendar_path = "/api/archive/days?tz=Asia%2FKathmandu";
    assert_eq!(
        get_json(app, calendar_path).await["days"],
        json!(["2026-11-18", "2026-11-15", "2026-11-14"])
    );

    let delete = || {
        Request::delete(format!("/api/tracks/{first_id}"))
            .body(Body::empty())
            .unwrap()
    };
    assert_eq!(send(app, delete()).await.status(), StatusCode::NO_CONTENT);
    assert_eq!(send(app, delete()).await.status(), StatusCode::NOT_FOUND);

    let summary = Request::get(format!("/api/tracks/{first_id}/summary"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(app, summary).await.status(), StatusCode::NOT_FOUND);
    assert_eq!(
        get_json(app, &format!("/api/tracks/{second_id}/summary")).await["file_name"],
        file_name
    );
    assert_eq!(
        get_json(app, calendar_path).await["days"],
        json!(["2026-11-15"])
    );

    let map = get_json(
        app,
        "/api/archive/map?start=2026-11-14T00:00:00Z&end=2026-11-18T00:00:00Z",
    )
    .await;
    assert_eq!(
        map["tracks"],
        json!([{ "id": second_id, "segments": [{ "kind": "waypoint", "points": [[27.0, 123.0]] }] }])
    );

    let history = get_json(app, "/api/history?file_name=walk%25_").await;
    let events = history["events"].as_array().unwrap();
    assert_eq!(events.len(), 4);
    for (event, operation) in events.iter().zip(["delete", "export", "import", "import"]) {
        assert_eq!(event["operation"], operation);
        assert_eq!(event["file_name"], file_name);
        assert!(event["error"].is_null());
    }
    assert_eq!(events[2]["track_id"], second_id);
    assert!(events[0]["track_id"].is_null());
    assert!(events[1]["track_id"].is_null());
    assert!(events[3]["track_id"].is_null());

    let removed_export = Request::post(format!("/api/tracks/{first_id}/gpx"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(
        send(app, removed_export).await.status(),
        StatusCode::NOT_FOUND
    );

    let last = Request::delete(format!("/api/tracks/{second_id}"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(app, last).await.status(), StatusCode::NO_CONTENT);
    assert_eq!(
        get_json(app, calendar_path).await,
        json!({ "days": [], "has_undated": true })
    );
}
