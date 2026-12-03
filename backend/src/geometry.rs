use crate::models::{
    archive::TimeRange,
    geometry::{ParsedGpx, Point, Segment, SegmentKind, TrackChunk},
};

pub(crate) fn summarize(segments: Vec<Segment>) -> ParsedGpx {
    let mut parsed = ParsedGpx {
        name: None,
        segments,
        point_count: 0,
        distance_m: 0.0,
        ascent_m: None,
        started_at: None,
        ended_at: None,
    };
    for segment in &parsed.segments {
        parsed.point_count += segment.points.len() as i32;
        for point in &segment.points {
            if let Some(time) = point.time {
                parsed.started_at = Some(parsed.started_at.map_or(time, |start| start.min(time)));
                parsed.ended_at = Some(parsed.ended_at.map_or(time, |end| end.max(time)));
            }
        }
        if !matches!(segment.kind, SegmentKind::Waypoint) {
            for pair in segment.points.windows(2) {
                parsed.distance_m += distance(&pair[0], &pair[1]);
                if let (Some(from), Some(to)) = (pair[0].elevation, pair[1].elevation) {
                    *parsed.ascent_m.get_or_insert(0.0) += (to - from).max(0.0);
                }
            }
        }
    }
    parsed
}

pub(crate) fn distance(from: &Point, to: &Point) -> f64 {
    coordinate_distance([from.lat, from.lon], [to.lat, to.lon])
}

pub(crate) fn coordinate_distance(
    [from_lat, from_lon]: [f64; 2],
    [to_lat, to_lon]: [f64; 2],
) -> f64 {
    let lat_delta = (to_lat - from_lat).to_radians();
    let lon_delta = (to_lon - from_lon).to_radians();
    let a = (lat_delta / 2.0).sin().powi(2)
        + from_lat.to_radians().cos() * to_lat.to_radians().cos() * (lon_delta / 2.0).sin().powi(2);
    2.0 * 6_371_000.0 * a.clamp(0.0, 1.0).sqrt().asin()
}

#[derive(Default)]
pub(crate) struct Segments {
    items: Vec<Segment>,
    last: Option<(i32, i32)>,
}

impl Segments {
    fn points(&mut self, segment_no: i32, index: i32, kind: SegmentKind) -> &mut Vec<Point> {
        if self.last != Some((segment_no, index - 1)) {
            self.items.push(Segment {
                kind,
                points: Vec::new(),
            });
        }
        self.last = Some((segment_no, index));
        &mut self.items.last_mut().expect("segment is present").points
    }

    pub(crate) fn into_segments(self) -> Vec<Segment> {
        self.items
    }

    pub(crate) fn push_chunk(
        &mut self,
        chunk: TrackChunk,
        range: Option<TimeRange>,
        complete_length: Option<i32>,
    ) {
        let TrackChunk {
            segment_no,
            first_point,
            kind,
            points,
        } = chunk;
        if let Some(range) = range.filter(|_| complete_length.is_none()) {
            for (offset, point) in points.into_iter().enumerate() {
                if point
                    .time
                    .is_some_and(|time| range.start <= time && time < range.end)
                {
                    self.points(segment_no, first_point + offset as i32, kind)
                        .push(point);
                }
            }
        } else {
            let length = complete_length.unwrap_or(points.len() as i32);
            self.points(segment_no, first_point, kind).extend(points);
            self.last = Some((segment_no, first_point + length - 1));
        }
    }
}

// Keep each segment represented and preserve the ends of sampled lines.
pub(crate) fn sample(segments: &mut [Segment], budget: usize) -> bool {
    let total: usize = segments.iter().map(|segment| segment.points.len()).sum();
    let minimum: usize = segments
        .iter()
        .map(|segment| segment.points.len().min(2))
        .sum();
    let budget = budget.max(minimum);
    if total <= budget {
        return false;
    }

    let mut previous = 0;
    let mut available = 0;
    for segment in segments {
        let length = segment.points.len();
        let keep = length.min(2);
        available += length - keep;
        let allocated = available * (budget - minimum) / (total - minimum);
        let limit = keep + allocated - previous;
        previous = allocated;
        if limit >= length {
            continue;
        }

        let mut index = 0;
        segment.points.retain(|_| {
            let here = index;
            index += 1;
            here == 0
                || here * (limit - 1) / (length - 1) != (here - 1) * (limit - 1) / (length - 1)
        });
    }
    true
}
