use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode},
};
use serde_json::json;

use super::{get_json, import, read_json, send};

pub(super) async fn shows_stays_moves_and_observations_without_bridging_gaps(app: &Router) {
    let gpx = br#"<gpx>
      <wpt lat="1" lon="1"><time>2026-11-12T18:14:59Z</time></wpt>
      <wpt lat="2" lon="2"><time>2026-11-12T18:25:00Z</time></wpt>
      <trk><trkseg>
        <trkpt lat="0" lon="0"><time>2026-11-12T18:15:00Z</time></trkpt>
        <trkpt lat="0" lon="0.0001"><time>2026-11-12T18:18:00Z</time></trkpt>
        <trkpt lat="0" lon="0.0002"><time>2026-11-12T18:21:00Z</time></trkpt>
        <trkpt lat="0" lon="0.02"><time>2026-11-12T18:30:00Z</time></trkpt>
        <trkpt lat="0" lon="0.0202"><time>2026-11-12T18:36:00Z</time></trkpt>
        <trkpt lat="0" lon="0.0201"><time>2026-11-12T18:42:00Z</time></trkpt>
        <trkpt lat="0" lon="5"><time>2026-11-12T19:35:00Z</time></trkpt>
        <trkpt lat="0" lon="7"><time>2026-11-13T18:15:00Z</time></trkpt>
      </trkseg></trk>
    </gpx>"#;
    let track = read_json(import(app, "journey.gpx", gpx).await, StatusCode::CREATED).await;
    let path = "/api/archive/journey?start=2026-11-12T18:15:00Z&end=2026-11-13T18:15:00Z";
    let journey = get_json(app, path).await;
    let entries = journey["entries"].as_array().unwrap();
    assert_eq!(entries.len(), 5);
    for (entry, kind) in entries
        .iter()
        .zip(["stay", "move", "observation", "stay", "observation"])
    {
        assert_eq!(entry["kind"], kind);
        assert_eq!(entry["track_id"], track["id"]);
    }
    assert_eq!(entries[0]["started_at"], "2026-11-12T18:15:00Z");
    assert_eq!(entries[0]["ended_at"], "2026-11-12T18:21:00Z");
    assert_eq!(entries[0]["point_count"], 3);
    assert!(entries[0]["path"].is_null());
    assert!((entries[0]["position"][1].as_f64().unwrap() - 0.0001).abs() < 1e-9);
    assert_eq!(entries[1]["path"], json!([[0.0, 0.0002], [0.0, 0.02]]));
    assert_eq!(entries[1]["started_at"], entries[0]["ended_at"]);
    assert_eq!(entries[1]["ended_at"], entries[3]["started_at"]);
    assert_eq!(entries[4]["started_at"], "2026-11-12T19:35:00Z");
    assert_eq!(journey["stay_count"], 2);
    assert_eq!(journey["moving_seconds"], 540);
    assert!((2200.0..2203.0).contains(&journey["distance_m"].as_f64().unwrap()));

    let invalid =
        Request::get("/api/archive/journey?start=2026-11-12T00:00:00Z&end=2026-11-15T00:00:00Z")
            .body(Body::empty())
            .unwrap();
    assert_eq!(send(app, invalid).await.status(), StatusCode::BAD_REQUEST);
}
