use sqlx::{PgConnection, PgExecutor};
use uuid::Uuid;

use crate::models::place::Place;

pub(crate) async fn list<'e>(executor: impl PgExecutor<'e>) -> Result<Vec<Place>, sqlx::Error> {
    sqlx::query_as(include_str!("sql/places/list.sql"))
        .fetch_all(executor)
        .await
}

pub(crate) async fn lock_names(connection: &mut PgConnection) -> Result<(), sqlx::Error> {
    sqlx::query(include_str!("sql/places/lock_names.sql"))
        .execute(connection)
        .await?;
    Ok(())
}

pub(crate) async fn insert(
    connection: &mut PgConnection,
    name: &str,
    [latitude, longitude]: [f64; 2],
) -> Result<Place, sqlx::Error> {
    sqlx::query_as(include_str!("sql/places/insert.sql"))
        .bind(Uuid::new_v4())
        .bind(name)
        .bind(latitude)
        .bind(longitude)
        .fetch_one(connection)
        .await
}

pub(crate) async fn rename(
    connection: &mut PgConnection,
    id: Uuid,
    name: &str,
) -> Result<Place, sqlx::Error> {
    sqlx::query_as(include_str!("sql/places/rename.sql"))
        .bind(id)
        .bind(name)
        .fetch_one(connection)
        .await
}
