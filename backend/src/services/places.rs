use sqlx::PgPool;

use crate::{db, geometry::coordinate_distance, models::place::Place};

const MATCH_RADIUS_M: f64 = 100.0;
const LATITUDE_MARGIN: f64 = MATCH_RADIUS_M / 111_000.0;

pub(crate) fn closest(places: &[Place], position: [f64; 2]) -> Option<&Place> {
    // The database orders by latitude, so skip positions that cannot be within range.
    let first = places.partition_point(|place| place.latitude < position[0] - LATITUDE_MARGIN);
    places[first..]
        .iter()
        .take_while(|place| place.latitude <= position[0] + LATITUDE_MARGIN)
        .filter_map(|place| {
            let distance = coordinate_distance(position, [place.latitude, place.longitude]);
            (distance <= MATCH_RADIUS_M).then_some((place, distance))
        })
        .min_by(|a, b| a.1.total_cmp(&b.1).then(a.0.id.cmp(&b.0.id)))
        .map(|(place, _)| place)
}

pub(crate) async fn name_at(
    pool: &PgPool,
    position: [f64; 2],
    name: &str,
) -> Result<Place, sqlx::Error> {
    let mut transaction = pool.begin().await?;
    // Serialize lookup and write so concurrent requests cannot name the same spot twice.
    db::places::lock_names(&mut transaction).await?;
    let places = db::places::list(&mut *transaction).await?;
    let place = match closest(&places, position) {
        Some(place) => db::places::rename(&mut transaction, place.id, name).await?,
        None => db::places::insert(&mut transaction, name, position).await?,
    };
    transaction.commit().await?;
    Ok(place)
}
