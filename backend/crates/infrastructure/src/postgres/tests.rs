use super::*;

#[tokio::test]
async fn probe_fails_within_a_second_when_postgres_is_unreachable() {
    let probe = PostgresProbe::new(lazy_pool("postgres://selah@127.0.0.1:1/selah", 1).unwrap());
    let started = std::time::Instant::now();
    assert!(!probe.probe().await);
    assert!(started.elapsed() < Duration::from_millis(1500));
}

#[test]
fn rejects_an_invalid_url() {
    assert!(lazy_pool("not a url", 1).is_err());
}

#[test]
fn rejects_a_url_of_another_database() {
    assert!(lazy_pool("mysql://selah@127.0.0.1/selah", 1).is_err());
}
