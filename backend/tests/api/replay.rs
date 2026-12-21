use axum::{Router, http::StatusCode};
use chrono::DateTime;

use super::{get_json, import};

pub(super) async fn clips_replay_to_the_day_and_preserves_gaps(app: &Router) {
    let gpx = br#"<gpx><trk><trkseg>
      <trkpt lat="0" lon="0"><time>2026-11-12T18:14:59Z</time></trkpt>
      <trkpt lat="0" lon="1"><time>2026-11-12T18:15:00Z</time></trkpt>
      <trkpt lat="0" lon="2"><time>2026-11-12T18:20:00Z</time></trkpt>
      <trkpt lat="0" lon="3"><time>2026-11-12T22:00:00Z</time></trkpt>
      <trkpt lat="0" lon="4"><time>2026-11-13T18:15:00Z</time></trkpt>
    </trkseg></trk><wpt lat="2" lon="2"><time>2026-11-12T18:18:00Z</time></wpt></gpx>"#;
    assert_eq!(
        import(app, "replay.gpx", gpx).await.status(),
        StatusCode::CREATED
    );
    let response = get_json(
        app,
        "/api/archive/replay?start=2026-11-12T18:15:00Z&end=2026-11-13T18:15:00Z",
    )
    .await;

    let runs = response["runs"].as_array().unwrap();
    let mut lengths: Vec<_> = runs
        .iter()
        .map(|run| run.as_array().unwrap().len())
        .collect();
    lengths.sort_unstable();
    assert_eq!(lengths, [1, 1, 2]);
    let continuous = runs
        .iter()
        .find(|run| run.as_array().unwrap().len() == 2)
        .unwrap();
    let midnight = DateTime::parse_from_rfc3339("2026-11-12T18:15:00Z")
        .unwrap()
        .timestamp_millis();
    assert_eq!(continuous[0][0], midnight);
    assert_eq!(continuous[0][2], 1.0);
    assert_eq!(continuous[1][2], 2.0);

    let density = response["density"].as_array().unwrap();
    assert_eq!(density.len(), 48);
    assert_eq!(density[0], 3);
    assert_eq!(density[7], 1);
    assert_eq!(
        density
            .iter()
            .map(|count| count.as_u64().unwrap())
            .sum::<u64>(),
        4
    );
    assert_eq!(response["sampled"], false);
}
