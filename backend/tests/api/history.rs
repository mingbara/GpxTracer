use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode},
};

use super::{get_json, import, send};

pub(super) async fn orders_file_names_across_history_pages(app: &Router) {
    for name in std::iter::once("Alpha.gpx")
        .chain(std::iter::repeat_n("alpha.gpx", 30))
        .chain(["zulu.gpx"])
    {
        assert_eq!(
            import(app, name, b"invalid GPX").await.status(),
            StatusCode::UNPROCESSABLE_ENTITY
        );
    }
    let unnamed = Request::post("/api/tracks").body(Body::empty()).unwrap();
    assert_eq!(send(app, unnamed).await.status(), StatusCode::BAD_REQUEST);

    let recent = get_json(app, "/api/history").await;
    assert!(recent["events"][0]["file_name"].is_null());

    let sorted = get_json(app, "/api/history?order=file_name").await;
    let events = sorted["events"].as_array().unwrap();
    assert_eq!(events.len(), 30);
    for (event, id) in events.iter().zip((2..=31).rev()) {
        assert_eq!(event["file_name"], "alpha.gpx");
        assert_eq!(event["id"], id);
    }

    let next = get_json(
        app,
        &format!(
            "/api/history?order=file_name&before={}",
            sorted["next_before"]
        ),
    )
    .await;
    let events = next["events"].as_array().unwrap();
    assert_eq!(events.len(), 3);
    assert_eq!(events[0]["file_name"], "Alpha.gpx");
    assert_eq!(events[1]["file_name"], "zulu.gpx");
    assert!(events[2]["file_name"].is_null());
    assert!(next["next_before"].is_null());

    assert_eq!(
        import(app, "copy-Alpha.gpx", b"invalid GPX").await.status(),
        StatusCode::UNPROCESSABLE_ENTITY
    );
    for path in [
        "/api/history?file_name=Alpha.gpx&exact=true",
        "/api/history?file_name=Alpha.gpx&exact=true&order=file_name",
    ] {
        let exact = get_json(app, path).await;
        let events = exact["events"].as_array().unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0]["file_name"], "Alpha.gpx");
        assert!(exact["next_before"].is_null());
    }
}
