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
