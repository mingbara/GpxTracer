use chrono::Duration;
use futures_util::TryStreamExt;
use sqlx::PgPool;

use crate::{
    db,
    geometry::{Segments, sample},
    models::{
        archive::TimeRange,
        geometry::{Point, Segment, SegmentKind},
        replay::ReplayDay,
    },
};

const SAMPLE_BUDGET: usize = 6_000;
const BUCKET_MINUTES: i64 = 30;
const MAX_PLAYBACK_GAP: Duration = Duration::minutes(30);

pub(crate) async fn day(pool: &PgPool, range: TimeRange) -> Result<ReplayDay, sqlx::Error> {
    let millis_per_bucket = Duration::minutes(BUCKET_MINUTES).num_milliseconds();
    let millis = (range.end - range.start).num_milliseconds();
    let mut density = vec![0; ((millis + millis_per_bucket - 1) / millis_per_bucket) as usize];
    let mut runs = Vec::new();
    {
        let mut connection = pool.acquire().await?;
        let mut chunks = db::archive::map_chunks(&mut connection, Some(range), false);
        let mut assembled = Segments::default();
        let mut track_id = None;

        while let Some(row) = chunks.try_next().await? {
            if track_id.is_some_and(|id| id != row.track_id) {
                add_runs(
                    &mut runs,
                    std::mem::take(&mut assembled),
                    range,
                    &mut density,
                );
            }
            track_id = Some(row.track_id);
            assembled.push_chunk(
                row.chunk,
                Some(range),
                row.complete.then_some(row.point_count),
            );
        }
        add_runs(&mut runs, assembled, range, &mut density);
    }

    let dropped_runs = limit_runs(&mut runs);
    let sampled = sample(&mut runs, SAMPLE_BUDGET) || dropped_runs;
    Ok(ReplayDay {
        runs: runs
            .into_iter()
            .map(|run| {
                run.points
                    .into_iter()
                    .filter_map(|point| {
                        point
                            .time
                            .map(|time| (time.timestamp_millis(), point.lat, point.lon))
                    })
                    .collect()
            })
            .collect(),
        density,
        sampled,
    })
}

fn limit_runs(runs: &mut Vec<Segment>) -> bool {
    let minimum: usize = runs.iter().map(|run| run.points.len().min(2)).sum();
    if minimum <= SAMPLE_BUDGET {
        return false;
    }

    // Dense waypoint archives can exceed the budget even with one point per run.
    runs.sort_by_key(|run| run.points[0].time);
    let slots = SAMPLE_BUDGET / 2 - 1;
    let span = runs.len() - 1;
    let mut index = 0;
    runs.retain(|_| {
        let here = index;
        index += 1;
        here == 0 || here * slots / span > (here - 1) * slots / span
    });
    true
}

fn add_runs(runs: &mut Vec<Segment>, assembled: Segments, range: TimeRange, density: &mut [usize]) {
    for segment in assembled.into_segments() {
        let mut current = Vec::<Point>::new();
        let mut previous = None;
        for point in segment.points {
            let Some(time) = point.time else { continue };
            let bucket = (time - range.start).num_minutes() / BUCKET_MINUTES;
            if let Some(count) = density.get_mut(bucket as usize) {
                *count += 1;
            }
            if let Some(last) = previous {
                let gap = time - last;
                if matches!(segment.kind, SegmentKind::Waypoint)
                    || gap <= Duration::zero()
                    || gap > MAX_PLAYBACK_GAP
                {
                    runs.push(Segment {
                        kind: segment.kind,
                        points: std::mem::take(&mut current),
                    });
                }
            }
            previous = Some(time);
            current.push(point);
        }
        if !current.is_empty() {
            runs.push(Segment {
                kind: segment.kind,
                points: current,
            });
        }
    }
}
