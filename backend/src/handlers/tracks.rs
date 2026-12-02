use axum::{
    Json,
    extract::{Multipart, Path, Query, State, multipart::MultipartRejection},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    db,
    error::ApiError,
    gpx,
    models::track::{Track, TrackSummary},
    services,
};

use super::archive::RangeQuery;

pub(crate) const MAX_FILE_BYTES: usize = 16 * 1024 * 1024;

#[derive(Deserialize)]
pub(crate) struct TrackQuery {
    #[serde(flatten)]
    range: RangeQuery,
    #[serde(default)]
    preview: bool,
}

pub(crate) async fn list(State(pool): State<PgPool>) -> Result<Json<Vec<TrackSummary>>, ApiError> {
    Ok(Json(db::tracks::list(&pool).await?))
}

pub(crate) async fn summary(
    State(pool): State<PgPool>,
    Path(id): Path<Uuid>,
) -> Result<Json<TrackSummary>, ApiError> {
    let track = db::tracks::summary(&pool, id)
        .await?
        .ok_or_else(ApiError::not_found)?;
    Ok(Json(track))
}

pub(crate) async fn delete(
    State(pool): State<PgPool>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    if db::tracks::delete(&pool, id).await? {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(ApiError::not_found())
    }
}

pub(crate) async fn detail(
    State(pool): State<PgPool>,
    Path(id): Path<Uuid>,
    Query(query): Query<TrackQuery>,
) -> Result<Json<Track>, ApiError> {
    let range = query.range.time_range()?;
    let track = services::archive::track(&pool, id, range, query.preview)
        .await?
        .ok_or_else(ApiError::not_found)?;
    Ok(Json(track))
}

pub(crate) async fn import(
    State(pool): State<PgPool>,
    multipart: Result<Multipart, MultipartRejection>,
) -> Result<(StatusCode, Json<TrackSummary>), ApiError> {
    let mut file_name = None;
    match read_and_store_gpx(&pool, multipart, &mut file_name).await {
        Err(error) if error.is_client_error() => {
            db::history::record_failure(&pool, "import", file_name.as_deref(), error.message())
                .await?;
            Err(error)
        }
        result => result,
    }
}

async fn read_and_store_gpx(
    pool: &PgPool,
    multipart: Result<Multipart, MultipartRejection>,
    file_name: &mut Option<String>,
) -> Result<(StatusCode, Json<TrackSummary>), ApiError> {
    let mut multipart = multipart
        .map_err(|_| ApiError::new(StatusCode::BAD_REQUEST, "請以表單上傳一個 GPX 檔案。"))?;
    let field = multipart
        .next_field()
        .await
        .map_err(multipart_error)?
        .filter(|field| field.name() == Some("file"))
        .ok_or_else(|| ApiError::new(StatusCode::BAD_REQUEST, "請選擇一個 GPX 檔案。"))?;
    let filename = clean_file_name(field.file_name().unwrap_or("track.gpx"));
    *file_name = Some(filename.clone());
    let bytes = field.bytes().await.map_err(multipart_error)?;
    if bytes.len() > MAX_FILE_BYTES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "GPX 檔案不得超過 16 MiB。",
        ));
    }
    if multipart
        .next_field()
        .await
        .map_err(multipart_error)?
        .is_some()
    {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "每次可上傳一個 GPX 檔案。",
        ));
    }

    let (gpx, bytes) = tokio::task::spawn_blocking(move || {
        let gpx = gpx::parse(&bytes);
        (gpx, bytes)
    })
    .await
    .map_err(|error| {
        tracing::error!(%error, "GPX parser did not finish");
        ApiError::internal()
    })?;
    let gpx = gpx.map_err(|error| ApiError::new(StatusCode::UNPROCESSABLE_ENTITY, error))?;
    let fallback_name = filename
        .rsplit_once('.')
        .filter(|(stem, _)| !stem.is_empty())
        .map_or(filename.as_str(), |(stem, _)| stem);
    let name = gpx.name.as_deref().unwrap_or(fallback_name);
    let track = db::tracks::insert(pool, &filename, name, &bytes, &gpx).await?;
    Ok((StatusCode::CREATED, Json(track)))
}

fn multipart_error(error: axum::extract::multipart::MultipartError) -> ApiError {
    if error.status() == StatusCode::PAYLOAD_TOO_LARGE {
        ApiError::new(StatusCode::PAYLOAD_TOO_LARGE, "GPX 檔案不得超過 16 MiB。")
    } else {
        ApiError::new(
            StatusCode::BAD_REQUEST,
            "無法讀取上傳內容，請重新選擇 GPX 檔案。",
        )
    }
}

fn clean_file_name(name: &str) -> String {
    let name: String = name
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default()
        .trim()
        .chars()
        .filter(|character| !character.is_control())
        .take(200)
        .collect();
    if matches!(name.as_str(), "" | "." | "..") {
        "track.gpx".into()
    } else {
        name
    }
}

pub(crate) async fn export(
    State(pool): State<PgPool>,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    let not_found = ApiError::not_found();
    let file = db::tracks::export(&pool, id, not_found.message())
        .await?
        .ok_or(not_found)?;

    let mut headers = HeaderMap::new();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/gpx+xml"),
    );
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_str(&content_disposition(&file.file_name))
            .map_err(|_| ApiError::internal())?,
    );

    Ok((headers, file.original_gpx).into_response())
}

fn content_disposition(name: &str) -> String {
    use std::fmt::Write;
    let mut header = String::from("attachment; filename=\"track.gpx\"; filename*=UTF-8''");
    for byte in name.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.') {
            header.push(char::from(byte));
        } else {
            write!(&mut header, "%{byte:02X}").expect("writing to a String succeeds");
        }
    }
    if !name.to_ascii_lowercase().ends_with(".gpx") {
        header.push_str(".gpx");
    }
    header
}
