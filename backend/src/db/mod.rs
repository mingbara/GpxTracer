pub(crate) mod archive;
pub(crate) mod geocoding;
pub(crate) mod history;
pub(crate) mod places;
pub(crate) mod tracks;

use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};

pub async fn connect_database() -> Result<PgPool, Box<dyn std::error::Error>> {
    let options = match std::env::var("DATABASE_URL") {
        Ok(url) => url.parse()?,
        Err(std::env::VarError::NotPresent) => PgConnectOptions::new(),
        Err(error) => return Err(error.into()),
    };

    let pool = PgPoolOptions::new()
        .max_connections(10)
        .connect_with(options)
        .await?;
    sqlx::migrate!().run(&pool).await?;
    Ok(pool)
}

pub(crate) async fn ping(pool: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::query(include_str!("sql/health.sql"))
        .execute(pool)
        .await?;
    Ok(())
}
