use chrono::Duration;
use futures_util::TryStreamExt;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    db,
    geometry::{Segments, distance},
    models::{
        archive::TimeRange,
        geometry::{Point, SegmentKind},
        journey::{DayJourney, JourneyEntry, JourneyKind},
    },
};

const STAY_RADIUS_M: f64 = 100.0;
const MIN_STAY: Duration = Duration::minutes(5);
const MAX_SAMPLE_GAP: Duration = Duration::minutes(30);

pub(crate) async fn day(pool: &PgPool, range: TimeRange) -> Result<DayJourney, sqlx::Error> {
    let mut entries = Vec::new();
    {
        let mut connection = pool.acquire().await?;
        let mut chunks = db::archive::map_chunks(&mut connection, Some(range), false);
        let mut assembled = Segments::default();
        let mut track_id = None;

        while let Some(row) = chunks.try_next().await? {
            if let Some(id) = track_id
                && id != row.track_id
            {
                add_track(&mut entries, id, std::mem::take(&mut assembled));
            }
            track_id = Some(row.track_id);
            assembled.push_chunk(
                row.chunk,
                Some(range),
                row.complete.then_some(row.point_count),
            );
        }
        if let Some(id) = track_id {
            add_track(&mut entries, id, assembled);
        }
    }

    entries.sort_by_key(|entry| (entry.started_at, entry.ended_at, entry.track_id));
    let mut journey = DayJourney {
        entries,
        ..DayJourney::default()
    };
    let mut moving_until = range.start;
    for entry in &journey.entries {
        match entry.kind {
            JourneyKind::Stay => journey.stay_count += 1,
            JourneyKind::Move => {
                journey.distance_m += entry.distance_m;
                // Time ranges from separate files can overlap.
                let uncovered_start = moving_until.max(entry.started_at);
                if entry.ended_at > uncovered_start {
                    journey.moving_seconds += (entry.ended_at - uncovered_start).num_seconds();
                    moving_until = entry.ended_at;
                }
            }
            JourneyKind::Observation => {}
        }
    }
    Ok(journey)
}

fn add_track(entries: &mut Vec<JourneyEntry>, id: Uuid, segments: Segments) {
    for segment in segments.into_segments() {
        if matches!(segment.kind, SegmentKind::Waypoint) {
            for point in &segment.points {
                add_entry(
                    entries,
                    id,
                    std::slice::from_ref(point),
                    JourneyKind::Observation,
                    0.0,
                );
            }
            continue;
        }

        for run in segment.points.chunk_by(|previous, next| {
            previous.time.zip(next.time).is_some_and(|(from, through)| {
                let gap = through - from;
                gap > Duration::zero() && gap <= MAX_SAMPLE_GAP
            })
        }) {
            add_run(entries, id, run);
        }
    }
}

fn add_run(entries: &mut Vec<JourneyEntry>, id: Uuid, points: &[Point]) {
    let mut anchor = 0;
    let mut move_start = 0;
    // Advance past each candidate cluster to scan the segment in linear time.
    while anchor + 1 < points.len() {
        let mut end = anchor + 1;
        while end < points.len() && distance(&points[anchor], &points[end]) <= STAY_RADIUS_M {
            end += 1;
        }
        let long_enough = points[anchor]
            .time
            .zip(points[end - 1].time)
            .is_some_and(|(from, through)| through - from >= MIN_STAY);
        if long_enough {
            if move_start < anchor {
                add_movement(entries, id, &points[move_start..=anchor]);
            }
            add_entry(entries, id, &points[anchor..end], JourneyKind::Stay, 0.0);
            move_start = end - 1;
        }
        anchor = end;
    }

    if move_start + 1 < points.len() || points.len() == 1 {
        add_movement(entries, id, &points[move_start..]);
    }
}

fn add_movement(entries: &mut Vec<JourneyEntry>, id: Uuid, points: &[Point]) {
    let distance_m: f64 = points
        .windows(2)
        .map(|pair| distance(&pair[0], &pair[1]))
        .sum();
    let kind = if distance_m > 0.0 {
        JourneyKind::Move
    } else {
        JourneyKind::Observation
    };
    add_entry(entries, id, points, kind, distance_m);
}

fn add_entry(
    entries: &mut Vec<JourneyEntry>,
    track_id: Uuid,
    points: &[Point],
    kind: JourneyKind,
    distance_m: f64,
) {
    let Some((started_at, ended_at)) = points
        .first()
        .and_then(|point| point.time)
        .zip(points.last().and_then(|point| point.time))
    else {
        return;
    };
    entries.push(JourneyEntry {
        kind,
        track_id,
        started_at,
        ended_at,
        point_count: points.len(),
        distance_m,
    });
}
