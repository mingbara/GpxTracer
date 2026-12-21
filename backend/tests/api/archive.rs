use std::collections::BTreeSet;

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode},
};
use serde_json::{Value, json};

use super::{get_json, import, read_json, send};

const RANGE: &str = "start=2026-11-11T18:15:00Z&end=2026-11-17T18:15:00Z";

pub(super) async fn includes_both_local_dates_and_maps_tracks_from_every_page(app: &Router) {
    // Midnight in Kathmandu splits a UTC hour at :15.
    let boundary = br#"<gpx><trk><trkseg>
        <trkpt lat="10" lon="10"><time>2026-11-11T18:14:59Z</time></trkpt>
        <trkpt lat="25" lon="121"><time>2026-11-11T18:15:00Z</time></trkpt>
        <trkpt lat="26" lon="122"><time>2026-11-17T18:14:59Z</time></trkpt>
        <trkpt lat="20" lon="20"><time>2026-11-17T18:15:00Z</time></trkpt>
    </trkseg></trk></gpx>"#;
    let boundary_track = read_json(
        import(app, "boundary.gpx", boundary).await,
        StatusCode::CREATED,
    )
    .await;
    let boundary_id = boundary_track["id"].as_str().unwrap();

    let outside = br#"<gpx>
        <wpt lat="30" lon="30"><time>2026-11-17T18:16:00Z</time></wpt>
    </gpx>"#;
    let outside_track = read_json(
        import(app, "outside.gpx", outside).await,
        StatusCode::CREATED,
    )
    .await;
    let outside_id = outside_track["id"].as_str().unwrap();

    let inside = br#"<gpx>
        <wpt lat="27" lon="123"><time>2026-11-15T12:00:00Z</time></wpt>
        <wpt lat="27.1" lon="123"><time>2026-11-15T13:00:00Z</time></wpt>
    </gpx>"#;
    let mut expected_ids = BTreeSet::from([boundary_id.to_string()]);
    for index in 1..=31 {
        let file_name = format!("archive-{index:02}.gpx");
        let track = read_json(import(app, &file_name, inside).await, StatusCode::CREATED).await;
        expected_ids.insert(track["id"].as_str().unwrap().to_string());
    }

    let calendar = get_json(app, "/api/archive/days?tz=Asia%2FKathmandu").await;
    assert_eq!(
        calendar,
        json!({
            "days": ["2026-11-18", "2026-11-17", "2026-11-15", "2026-11-12", "2026-11-11"],
            "has_undated": false,
        })
    );

    let timeline = get_json(
        app,
        &format!("/api/archive/timeline?{RANGE}&tz=Asia%2FKathmandu"),
    )
    .await;
    assert_eq!(
        timeline,
        json!([
            { "day": "2026-11-17", "track_count": 1, "point_count": 1 },
            { "day": "2026-11-15", "track_count": 31, "point_count": 62 },
            { "day": "2026-11-12", "track_count": 1, "point_count": 1 },
        ])
    );

    let invalid_zone = Request::get(format!("/api/archive/timeline?{RANGE}&tz=Invalid%2FZone"))
        .body(Body::empty())
        .unwrap();
    let error = read_json(send(app, invalid_zone).await, StatusCode::BAD_REQUEST).await;
    assert_eq!(error["message"], "無法辨識所選時區。");

    let list_path = format!("/api/archive/tracks?{RANGE}");
    let page = get_json(app, &list_path).await;
    assert_eq!(page["tracks"].as_array().unwrap().len(), 30);
    let before = page["next_before"].as_str().unwrap();
    let next = get_json(app, &format!("{list_path}&before={before}")).await;
    assert_eq!(next["tracks"].as_array().unwrap().len(), 2);
    assert!(next["next_before"].is_null());

    let listed: BTreeSet<_> = ids(&page).union(&ids(&next)).copied().collect();
    let expected: BTreeSet<_> = expected_ids.iter().map(String::as_str).collect();
    assert_eq!(listed, expected);

    let map = get_json(app, &format!("/api/archive/map?{RANGE}")).await;
    let mapped = ids(&map);
    assert_eq!(map["tracks"].as_array().unwrap().len(), 32);
    assert_eq!(mapped, expected);
    assert!(!mapped.contains(outside_id));
    assert_eq!(map["sampled"], false);

    let clipped = map["tracks"]
        .as_array()
        .unwrap()
        .iter()
        .find(|track| track["id"] == boundary_id)
        .unwrap();
    assert_eq!(
        clipped["segments"],
        json!([{ "kind": "track", "points": [[25.0, 121.0], [26.0, 122.0]] }])
    );

    let focused = get_json(
        app,
        "/api/archive/map?start=2026-11-11T18:15:00Z&end=2026-11-12T18:15:00Z",
    )
    .await;
    assert_eq!(
        focused["tracks"],
        json!([{ "id": boundary_id, "segments": [{ "kind": "track", "points": [[25.0, 121.0]] }] }])
    );
}

fn ids(page: &Value) -> BTreeSet<&str> {
    page["tracks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|track| track["id"].as_str().unwrap())
        .collect()
}
