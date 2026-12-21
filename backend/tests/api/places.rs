use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use serde_json::{Value, json};

use super::{get_json, import, read_json, send};

pub(super) async fn resolves_named_places_across_days_and_source_files(app: &Router) {
    let first =
        br#"<gpx><wpt lat="0" lon="179.9997"><time>2026-11-12T12:00:00Z</time></wpt></gpx>"#;
    let later = br#"<gpx>
        <wpt lat="0" lon="-179.9998"><time>2026-11-13T10:00:00Z</time></wpt>
        <wpt lat="0" lon="179.9975"><time>2026-11-13T15:00:00Z</time></wpt>
        </gpx>"#;
    for (name, gpx) in [
        ("first.gpx", first.as_slice()),
        ("later.gpx", later.as_slice()),
    ] {
        assert_eq!(import(app, name, gpx).await.status(), StatusCode::CREATED);
    }
    let first_path = "/api/archive/journey?start=2026-11-12T00:00:00Z&end=2026-11-13T00:00:00Z";
    let later_path = "/api/archive/journey?start=2026-11-13T00:00:00Z&end=2026-11-14T00:00:00Z";

    let first_entry = &get_json(app, first_path).await["entries"][0];
    assert!(first_entry["place"].is_null());
    let place = save_name(app, &first_entry["position"], "  海邊  ").await;
    assert_eq!(place["name"], "海邊");

    let later_entries = get_json(app, later_path).await;
    assert_eq!(later_entries["entries"][0]["place"], place);
    assert!(later_entries["entries"][1]["place"].is_null());

    let other = save_name(app, &later_entries["entries"][1]["position"], "海邊").await;
    assert_ne!(other["id"], place["id"]);
    let renamed = save_name(app, &later_entries["entries"][0]["position"], "港口").await;
    assert_eq!(renamed["id"], place["id"]);
    assert_eq!(renamed["longitude"], place["longitude"]);
    assert_eq!(
        get_json(app, first_path).await["entries"][0]["place"],
        renamed
    );
    let later_entries = get_json(app, later_path).await;
    assert_eq!(later_entries["entries"][0]["place"]["name"], "港口");
    assert_eq!(later_entries["entries"][1]["place"]["name"], "海邊");
}

async fn save_name(app: &Router, position: &Value, name: &str) -> Value {
    let request = Request::post("/api/places")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(
            json!({ "position": position, "name": name }).to_string(),
        ))
        .unwrap();
    read_json(send(app, request).await, StatusCode::OK).await
}
