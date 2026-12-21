use std::{collections::HashMap, io, time::Duration};

use reqwest::{Client, Url, redirect::Policy};
use serde::Deserialize;
use sqlx::PgPool;
use tokio::time::sleep;

use crate::{db::geocoding as db, models::geocoding::LookupResult};

#[derive(Clone)]
pub(crate) struct Enabled;

// Stops in the same cell share a lookup. One latitude cell is about 28 metres.
const CELLS_PER_DEGREE: f64 = 4_000.0;

pub(crate) async fn labels(
    pool: &PgPool,
    positions: Vec<[f64; 2]>,
) -> Result<Vec<LookupResult>, sqlx::Error> {
    let cells: Vec<_> = positions
        .into_iter()
        .map(|[lat, lon]| (cell(lat), cell(lon)))
        .collect();
    let mut unique = cells.clone();
    unique.sort_unstable();
    unique.dedup();
    let (latitudes, longitudes): (Vec<_>, Vec<_>) = unique.into_iter().unzip();

    db::enqueue(pool, &latitudes, &longitudes).await?;
    let found = db::list(pool, &latitudes, &longitudes)
        .await?
        .into_iter()
        .map(|row| {
            (
                (row.latitude_cell, row.longitude_cell),
                LookupResult {
                    label: row.label,
                    pending: !row.resolved,
                },
            )
        })
        .collect::<HashMap<_, _>>();

    Ok(cells
        .into_iter()
        .map(|key| found.get(&key).cloned().unwrap_or_default())
        .collect())
}

fn cell(degrees: f64) -> i32 {
    (degrees * CELLS_PER_DEGREE).round() as i32
}

pub(crate) struct Photon {
    client: Client,
    reverse_url: Url,
}

impl Photon {
    pub(crate) fn new(base_url: &str) -> Result<Self, Box<dyn std::error::Error>> {
        let mut reverse_url = Url::parse(base_url)?;
        if !matches!(reverse_url.scheme(), "http" | "https")
            || reverse_url.query().is_some()
            || reverse_url.fragment().is_some()
        {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "Invalid PHOTON_URL").into());
        }
        reverse_url
            .path_segments_mut()
            .map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "Invalid PHOTON_URL"))?
            .pop_if_empty()
            .push("reverse");
        let client = Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .timeout(Duration::from_secs(4))
            .build()?;
        Ok(Self {
            client,
            reverse_url,
        })
    }

    pub(crate) async fn run(self, pool: PgPool) {
        loop {
            let job = match db::claim(&pool).await {
                Ok(Some(job)) => job,
                Ok(None) => {
                    sleep(Duration::from_secs(1)).await;
                    continue;
                }
                Err(error) => {
                    tracing::warn!(%error, "Could not claim a Photon lookup");
                    sleep(Duration::from_secs(5)).await;
                    continue;
                }
            };

            let position = [job.latitude_cell, job.longitude_cell]
                .map(|cell| f64::from(cell) / CELLS_PER_DEGREE);
            match self.reverse(position).await {
                Ok(label) => {
                    if let Err(error) = db::finish(&pool, &job, label.as_deref()).await {
                        tracing::warn!(%error, "Could not save a Photon lookup");
                    }
                    sleep(Duration::from_millis(200)).await;
                }
                Err(error) => {
                    tracing::debug!(error = %error.without_url(), "Photon lookup will retry");
                    sleep(Duration::from_secs(5)).await;
                }
            }
        }
    }

    async fn reverse(&self, [lat, lon]: [f64; 2]) -> Result<Option<String>, reqwest::Error> {
        let response: Features = self
            .client
            .get(self.reverse_url.clone())
            .query(&[("lat", lat), ("lon", lon)])
            .query(&[("radius", "0.15"), ("limit", "5")])
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;

        // Prefer a street address. A nearby named shop may be a different stop.
        Ok(response
            .features
            .iter()
            .find(|feature| feature.properties.street().is_some())
            .and_then(|feature| feature.properties.label())
            .or_else(|| {
                response
                    .features
                    .iter()
                    .find_map(|feature| feature.properties.label())
            }))
    }
}

#[derive(Deserialize)]
struct Features {
    features: Vec<Feature>,
}

#[derive(Deserialize)]
struct Feature {
    properties: Address,
}

#[derive(Deserialize)]
struct Address {
    #[serde(rename = "type")]
    place_type: Option<String>,
    name: Option<String>,
    street: Option<String>,
    housenumber: Option<String>,
    locality: Option<String>,
    district: Option<String>,
    city: Option<String>,
    state: Option<String>,
}

impl Address {
    fn name_at_type(&self, kind: &str) -> Option<&str> {
        self.name
            .as_deref()
            .filter(|_| self.place_type.as_deref() == Some(kind))
    }

    fn street(&self) -> Option<&str> {
        self.street
            .as_deref()
            .or_else(|| self.name_at_type("street"))
    }

    fn label(&self) -> Option<String> {
        let mut parts = Vec::new();
        if let Some(street) = self.street() {
            parts.push(match self.housenumber.as_deref() {
                Some(number) => format!("{number} {street}"),
                None => street.to_owned(),
            });
        }
        for part in [
            self.locality
                .as_deref()
                .or(self.district.as_deref())
                .or_else(|| self.name_at_type("locality"))
                .or_else(|| self.name_at_type("district")),
            self.city.as_deref().or_else(|| self.name_at_type("city")),
        ]
        .into_iter()
        .flatten()
        {
            if !parts.iter().any(|existing| existing == part) {
                parts.push(part.to_owned());
            }
        }
        if parts.is_empty() {
            return self
                .state
                .clone()
                .or_else(|| self.name_at_type("state").map(str::to_owned));
        }
        Some(parts.join(", "))
    }
}
