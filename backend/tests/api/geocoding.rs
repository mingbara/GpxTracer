use std::{
    collections::HashMap,
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
    time::Duration,
};

use axum::{Json, extract::Query, routing::get};
use gpx_tracer::build_router_with_photon;
use serde_json::json;
use sqlx::PgPool;
use tokio::{
    net::TcpListener,
    sync::Notify,
    time::{sleep, timeout},
};

use super::*;

pub(super) async fn queues_and_caches_photon_lookups(disabled: &Router, pool: &PgPool) {
    let inputs = json!([
        [-27.46899, 153.02349],
        [-27.46902, 153.02353],
        [-27.6, 153.1],
        [-27.7, 153.1]
    ]);
    let empty = json!({"label": null, "pending": false});
    assert_eq!(
        lookup(disabled, &inputs).await,
        json!([empty, empty, empty, empty])
    );
    let calls = Arc::new(AtomicUsize::new(0));
    let photon_calls = Arc::clone(&calls);
    let complete_address = Arc::new(Notify::new());
    let photon_address = Arc::clone(&complete_address);
    let photon = Router::new().route("/reverse", get(move |Query(query): Query<HashMap<String, String>>| {
        let photon_calls = Arc::clone(&photon_calls);
        let photon_address = Arc::clone(&photon_address);
        async move {
            photon_calls.fetch_add(1, Ordering::Relaxed);
            assert_eq!(query["limit"], "5");
            assert_eq!(query["radius"], "0.15");
            if query["lat"] == "-27.6" {
                return Json(json!({"features": []}));
            }
            if query["lat"] == "-27.7" {
                return Json(json!({"features": [
                    {"properties": {"name": "Brisbane", "type": "city", "state": "Queensland"}}
                ]}));
            }
            assert_eq!(query["lat"], "-27.469");
            assert_eq!(query["lon"], "153.0235");
            photon_address.notified().await;
            Json(json!({"features": [
                {"properties": {"name": "Nearby shop", "city": "Brisbane"}},
                {"properties": {"name": "Adelaide Street", "type": "street", "city": "Brisbane"}}
            ]}))
        }
    }));
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let provider = tokio::spawn(async move { axum::serve(listener, photon).await.unwrap() });
    let (app, worker) = build_router_with_photon(pool.clone(), &url).unwrap();

    let initial = lookup(&app, &inputs).await;
    assert!(initial[0]["pending"].as_bool().unwrap());
    complete_address.notify_one();
    let results = timeout(Duration::from_secs(6), async {
        loop {
            let results = lookup(&app, &inputs).await;
            if results
                .as_array()
                .unwrap()
                .iter()
                .all(|row| row["pending"] == false)
            {
                break results;
            }
            sleep(Duration::from_millis(40)).await;
        }
    })
    .await
    .expect("Photon lookup should resolve");
    let found = json!({"label": "Adelaide Street, Brisbane", "pending": false});
    let city = json!({"label": "Brisbane", "pending": false});
    assert_eq!(results, json!([found, found, empty, city]));
    worker.abort();
    provider.abort();

    let (restarted, worker) = build_router_with_photon(pool.clone(), &url).unwrap();
    assert_eq!(lookup(&restarted, &inputs).await, results);
    assert_eq!(calls.load(Ordering::Relaxed), 3);
    worker.abort();
}

async fn lookup(app: &Router, positions: &Value) -> Value {
    let request = Request::post("/api/places/reverse")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(json!({ "positions": positions }).to_string()))
        .unwrap();
    read_json(send(app, request).await, StatusCode::OK).await
}
