use futures_util::TryStreamExt;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    db,
    geometry::{Segments, sample, summarize},
    models::{
        archive::{ArchiveMap, MapSegment, MapTrack, TimeRange},
        geometry::Segment,
        track::Track,
    },
};

const TRACK_PREVIEW_POINTS: usize = 6_000;
const MAP_POINT_BUDGET: usize = 40_000;

pub(crate) async fn track(
    pool: &PgPool,
    id: Uuid,
    range: Option<TimeRange>,
    preview: bool,
) -> Result<Option<Track>, sqlx::Error> {
    let Some(mut summary) = db::tracks::summary(pool, id).await? else {
        return Ok(None);
    };

    let mut assembled = Segments::default();
    for chunk in db::tracks::chunks(pool, id, range).await? {
        assembled.push_chunk(chunk, range, None);
    }
    let mut segments = assembled.into_segments();
    if range.is_some() {
        let measured = summarize(segments);
        summary.point_count = measured.point_count;
        summary.distance_m = measured.distance_m;
        summary.ascent_m = measured.ascent_m;
        summary.started_at = measured.started_at;
        summary.ended_at = measured.ended_at;
        segments = measured.segments;
    }

    let sampled = preview && sample(&mut segments, TRACK_PREVIEW_POINTS);
    Ok(Some(Track {
        summary,
        segments,
        sampled,
    }))
}

pub(crate) async fn map(
    pool: &PgPool,
    range: Option<TimeRange>,
) -> Result<ArchiveMap, sqlx::Error> {
    let mut transaction = db::archive::begin_snapshot(pool).await?;
    let counts = db::archive::map_counts(&mut transaction, range).await?;
    let mut map = ArchiveMap::default();
    if counts.track_count == 0 {
        transaction.commit().await?;
        return Ok(map);
    }

    let compact = counts.point_count as usize > MAP_POINT_BUDGET;
    let budget = if compact {
        (MAP_POINT_BUDGET / counts.track_count as usize).max(8)
    } else {
        MAP_POINT_BUDGET
    };

    {
        let mut chunks = db::archive::map_chunks(&mut transaction, range, compact);
        let mut segments = Segments::default();
        let mut track_id = None;
        while let Some(row) = chunks.try_next().await? {
            if let Some(previous) = track_id
                && previous != row.track_id
            {
                let completed = std::mem::take(&mut segments).into_segments();
                add_map_track(&mut map, previous, completed, budget);
            }
            track_id = Some(row.track_id);
            map.sampled |= row.chunk.points.len() < row.point_count as usize;
            segments.push_chunk(row.chunk, range, row.complete.then_some(row.point_count));
        }
        if let Some(id) = track_id {
            add_map_track(&mut map, id, segments.into_segments(), budget);
        }
    }
    transaction.commit().await?;
    Ok(map)
}

fn add_map_track(map: &mut ArchiveMap, id: Uuid, mut segments: Vec<Segment>, budget: usize) {
    if segments.is_empty() {
        return;
    }

    map.sampled |= sample(&mut segments, budget);
    map.tracks.push(MapTrack {
        id,
        segments: segments
            .into_iter()
            .map(|segment| MapSegment {
                kind: segment.kind,
                points: segment
                    .points
                    .into_iter()
                    .map(|point| [point.lat, point.lon])
                    .collect(),
            })
            .collect(),
    });
}
