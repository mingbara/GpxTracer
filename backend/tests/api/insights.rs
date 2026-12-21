use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode},
};

use super::{get_json, import, read_json, send};

pub(super) async fn measures_timed_legs_and_local_days_across_chunks(app: &Router) {
    let gpx = br#"<gpx>
      <wpt lat="2" lon="0"><time>2026-11-12T18:15:00Z</time></wpt>
      <trk><trkseg>
        <trkpt lat="0" lon="0"><time>2026-11-12T17:59:00Z</time></trkpt>
        <trkpt lat="0" lon="0.01"><time>2026-11-12T18:14:59Z</time></trkpt>
        <trkpt lat="0" lon="0.02"><time>2026-11-12T18:15:00Z</time></trkpt>
        <trkpt lat="0" lon="0.03"><time>2026-11-12T19:00:00Z</time></trkpt>
        <trkpt lat="0" lon="90"/>
        <trkpt lat="0" lon="0.04"><time>2026-11-12T19:02:00Z</time></trkpt>
      </trkseg><trkseg>
        <trkpt lat="5" lon="5"><time>2026-11-12T20:00:00Z</time></trkpt>
      </trkseg></trk>
    </gpx>"#;
    let track = read_json(import(app, "insight.gpx", gpx).await, StatusCode::CREATED).await;
    let path = "/api/archive/insights?start=2026-11-11T18:15:00Z&end=2026-11-13T18:15:00Z&tz=Asia%2FKathmandu";
    let days = get_json(app, path).await;
    assert_eq!(days.as_array().unwrap().len(), 2);
    assert_eq!(days[0]["day"], "2026-11-12");
    assert_eq!(days[0]["point_count"], 2);
    assert!((1111.0..1113.0).contains(&days[0]["distance_m"].as_f64().unwrap()));
    assert_eq!(days[1]["day"], "2026-11-13");
    assert_eq!(days[1]["point_count"], 5);
    assert!((2223.0..2225.0).contains(&days[1]["distance_m"].as_f64().unwrap()));

    let next_day = get_json(app, "/api/archive/insights?start=2026-11-12T18:15:00Z&end=2026-11-13T18:15:00Z&tz=Asia%2FKathmandu").await;
    assert_eq!(next_day.as_array().unwrap().as_slice(), &[days[1].clone()]);

    let delete = Request::delete(format!("/api/tracks/{}", track["id"].as_str().unwrap()))
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(app, delete).await.status(), StatusCode::NO_CONTENT);
    assert!(get_json(app, path).await.as_array().unwrap().is_empty());
}
