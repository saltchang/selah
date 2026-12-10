use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;

pub type ProbeFuture<'a> = Pin<Box<dyn Future<Output = bool> + Send + 'a>>;

pub trait DependencyProbe: Send + Sync {
    fn name(&self) -> &'static str;
    /// Resolves to `true` when the dependency answers in time.
    fn probe(&self) -> ProbeFuture<'_>;
}

#[derive(Debug, PartialEq, Eq)]
pub struct Readiness {
    pub checks: Vec<(&'static str, bool)>,
}

impl Readiness {
    #[must_use]
    pub fn is_ready(&self) -> bool {
        self.checks.iter().all(|(_, passed)| *passed)
    }
}

pub async fn check_readiness(probes: &[Arc<dyn DependencyProbe>]) -> Readiness {
    let mut checks = Vec::with_capacity(probes.len());
    for probe in probes {
        checks.push((probe.name(), probe.probe().await));
    }
    Readiness { checks }
}

#[cfg(test)]
mod tests;
