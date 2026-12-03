use serde::Serialize;

#[derive(Default, Serialize)]
pub(crate) struct ReplayDay {
    // GPS samples are [epoch milliseconds, latitude, longitude].
    pub(crate) runs: Vec<Vec<(i64, f64, f64)>>,
    pub(crate) density: Vec<usize>,
    pub(crate) sampled: bool,
}
