use chrono::{DateTime, NaiveDateTime};
use encoding_rs::{UTF_16BE, UTF_16LE};
use roxmltree::{Document, Node, ParsingOptions};

use crate::{
    geometry::summarize,
    models::geometry::{ParsedGpx, Point, Segment, SegmentKind},
};

const MAX_POINTS: usize = 100_000;

pub(crate) fn parse(bytes: &[u8]) -> Result<ParsedGpx, String> {
    let xml = match bytes {
        [0xff, 0xfe, rest @ ..] => {
            UTF_16LE.decode_without_bom_handling_and_without_replacement(rest)
        }
        [0xfe, 0xff, rest @ ..] => {
            UTF_16BE.decode_without_bom_handling_and_without_replacement(rest)
        }
        _ => std::str::from_utf8(bytes)
            .ok()
            .map(|xml| xml.trim_start_matches('\u{feff}').into()),
    }
    .ok_or("GPX 檔案必須使用 UTF-8 或帶 BOM 的 UTF-16。")?;

    let document = Document::parse_with_options(
        &xml,
        ParsingOptions {
            nodes_limit: 1_000_000,
            ..ParsingOptions::default()
        },
    )
    .map_err(|error| format!("GPX XML 格式無法讀取（第 {} 行）。", error.pos().row))?;
    let root = document.root_element();
    let namespace = root.tag_name().namespace();
    if root.tag_name().name() != "gpx"
        || !matches!(
            namespace,
            None | Some("http://www.topografix.com/GPX/1/0" | "http://www.topografix.com/GPX/1/1")
        )
    {
        return Err("請選擇有效的 GPX 檔案。".into());
    }

    let name = children(root, "metadata")
        .find_map(|metadata| field(metadata, "name"))
        .or_else(|| field(root, "name"))
        .or_else(|| children(root, "trk").find_map(|track| field(track, "name")))
        .or_else(|| children(root, "rte").find_map(|route| field(route, "name")))
        .or_else(|| children(root, "wpt").find_map(|point| field(point, "name")))
        .map(|name| name.chars().take(200).collect());

    let mut segments = Vec::new();
    let mut count = 0;
    for track in children(root, "trk") {
        for segment in children(track, "trkseg") {
            read_segment(
                &mut segments,
                &mut count,
                SegmentKind::Track,
                children(segment, "trkpt"),
            )?;
        }
    }
    for route in children(root, "rte") {
        read_segment(
            &mut segments,
            &mut count,
            SegmentKind::Route,
            children(route, "rtept"),
        )?;
    }
    read_segment(
        &mut segments,
        &mut count,
        SegmentKind::Waypoint,
        children(root, "wpt"),
    )?;
    if segments.is_empty() {
        return Err("GPX 檔案中沒有可顯示的 GPS 座標。".into());
    }

    let mut parsed = summarize(segments);
    parsed.name = name;
    Ok(parsed)
}

fn read_segment<'a, 'input: 'a>(
    segments: &mut Vec<Segment>,
    count: &mut usize,
    kind: SegmentKind,
    nodes: impl Iterator<Item = Node<'a, 'input>>,
) -> Result<(), String> {
    let mut points = Vec::new();
    for node in nodes {
        if *count >= MAX_POINTS {
            return Err(format!("每個 GPX 檔案最多可包含 {MAX_POINTS} 個座標。"));
        }
        points.push(read_point(node)?);
        *count += 1;
    }
    if !points.is_empty() {
        segments.push(Segment { kind, points });
    }
    Ok(())
}

fn read_point(node: Node<'_, '_>) -> Result<Point, String> {
    let coordinate = |name, limit: f64| {
        node.attribute(name)
            .and_then(|value| value.parse::<f64>().ok())
            .filter(|value| (-limit..=limit).contains(value))
            .ok_or_else(|| {
                format!(
                    "第 {} 行有無效的 GPS 座標。",
                    node.document().text_pos_at(node.range().start).row
                )
            })
    };
    let elevation = field(node, "ele")
        .and_then(|value| value.parse::<f64>().ok())
        .filter(|value| (-100_000.0..=100_000.0).contains(value));
    let time = field(node, "time").and_then(|value| {
        DateTime::parse_from_rfc3339(value)
            .map(|time| time.to_utc())
            .or_else(|_| {
                NaiveDateTime::parse_from_str(value, "%Y-%m-%dT%H:%M:%S%.f")
                    .map(|time| time.and_utc())
            })
            .ok()
            .filter(|time| {
                use chrono::Datelike;
                (1..=9999).contains(&time.year())
            })
    });

    Ok(Point {
        lat: coordinate("lat", 90.0)?,
        lon: coordinate("lon", 180.0)?,
        elevation,
        time,
    })
}

fn children<'a, 'input: 'a>(
    parent: Node<'a, 'input>,
    name: &'static str,
) -> impl Iterator<Item = Node<'a, 'input>> {
    let namespace = parent.tag_name().namespace();
    parent.children().filter(move |node| {
        let tag = node.tag_name();
        node.is_element() && tag.name() == name && tag.namespace() == namespace
    })
}

fn field<'a>(parent: Node<'a, '_>, name: &'static str) -> Option<&'a str> {
    children(parent, name)
        .find_map(|node| node.text())
        .map(str::trim)
        .filter(|text| !text.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_namespaced_tracks_routes_and_waypoints_without_joining_segments() {
        let xml = br#"<gpx xmlns="http://www.topografix.com/GPX/1/1">
            <metadata><name>River &amp; park</name></metadata>
            <wpt lat="30" lon="100"><time>2026-01-01T06:00:00+10:00</time></wpt>
            <rte><rtept lat="10" lon="10"/></rte>
            <trk>
                <trkseg>
                    <trkpt lat="0" lon="0"><ele>10</ele></trkpt>
                    <trkpt lat="0" lon="0.01"><ele>15</ele><time>2026-01-01T00:00:00Z</time></trkpt>
                </trkseg>
                <trkseg><trkpt lat="20" lon="20"><ele>200</ele></trkpt></trkseg>
            </trk>
        </gpx>"#;
        let parsed = parse(xml).unwrap();
        assert_eq!(parsed.name.as_deref(), Some("River & park"));
        assert_eq!(parsed.point_count, 5);
        assert_eq!(parsed.segments.len(), 4);
        assert!((1111.0..1113.0).contains(&parsed.distance_m));
        assert_eq!(parsed.ascent_m, Some(5.0));
        assert_eq!(
            parsed.started_at.unwrap().to_rfc3339(),
            "2025-12-31T20:00:00+00:00"
        );
        assert_eq!(
            parsed.ended_at.unwrap().to_rfc3339(),
            "2026-01-01T00:00:00+00:00"
        );
    }

    #[test]
    fn rejects_empty_gpx_invalid_coordinates_and_external_entities() {
        for xml in [
            "<gpx/>",
            "<gpx><wpt lat=\"nan\" lon=\"0\"/></gpx>",
            "<!DOCTYPE gpx [<!ENTITY external SYSTEM \"urn:gpx-test:external\">]><gpx>&external;</gpx>",
        ] {
            assert!(parse(xml.as_bytes()).is_err());
        }
    }
}
