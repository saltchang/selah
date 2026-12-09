use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;

pub type ProbeFuture<'a> = Pin<Box<dyn Future<Output = bool> + Send + 'a>>;

/// A dependency the server needs before it can serve requests, such as the database.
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
mod tests {
    use super::*;

    struct Fixed(&'static str, bool);

    impl DependencyProbe for Fixed {
        fn name(&self) -> &'static str {
            self.0
        }
        fn probe(&self) -> ProbeFuture<'_> {
            let passed = self.1;
            Box::pin(async move { passed })
        }
    }

    fn block_on<F: Future>(future: F) -> F::Output {
        let waker = std::task::Waker::noop();
        let mut context = std::task::Context::from_waker(waker);
        let mut future = std::pin::pin!(future);
        loop {
            if let std::task::Poll::Ready(output) = future.as_mut().poll(&mut context) {
                return output;
            }
        }
    }

    #[test]
    fn ready_when_every_probe_passes() {
        let probes: Vec<Arc<dyn DependencyProbe>> = vec![Arc::new(Fixed("database", true))];
        assert!(block_on(check_readiness(&probes)).is_ready());
    }

    #[test]
    fn not_ready_names_the_failed_probe() {
        let probes: Vec<Arc<dyn DependencyProbe>> =
            vec![Arc::new(Fixed("database", false)), Arc::new(Fixed("other", true))];
        let readiness = block_on(check_readiness(&probes));
        assert!(!readiness.is_ready());
        assert_eq!(readiness.checks, vec![("database", false), ("other", true)]);
    }
}
