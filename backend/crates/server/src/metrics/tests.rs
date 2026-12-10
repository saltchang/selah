use super::*;

#[test]
fn exposes_build_info_and_request_duration_in_prometheus_format() {
    let recorder = builder().unwrap().build_recorder();
    let handle = recorder.handle();
    metrics::with_local_recorder(&recorder, || {
        record_build_info();
        metrics::histogram!("http_server_request_duration_seconds", "method" => "GET", "route" => "/health/live", "status_class" => "2xx").record(0.004);
    });
    let text = handle.render();
    assert!(
        text.contains(&format!(
            "selah_build_info{{version=\"{}\",commit=\"unknown\"}} 1",
            env!("CARGO_PKG_VERSION")
        )),
        "{text}"
    );
    assert!(text.contains("http_server_request_duration_seconds_bucket{method=\"GET\",route=\"/health/live\",status_class=\"2xx\",le=\"0.1\"} 1"), "{text}");
}
