use std::io::Write;
use std::sync::{Arc, Mutex};

use serde_json::Value;

use super::*;

#[derive(Clone, Default)]
struct Buffer(Arc<Mutex<Vec<u8>>>);

impl Write for Buffer {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(bytes);
        Ok(bytes.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

impl<'writer> MakeWriter<'writer> for Buffer {
    type Writer = Self;
    fn make_writer(&'writer self) -> Self::Writer {
        self.clone()
    }
}

fn lines(buffer: &Buffer) -> Vec<Value> {
    let bytes = buffer.0.lock().unwrap().clone();
    String::from_utf8(bytes)
        .unwrap()
        .lines()
        .map(|line| serde_json::from_str(line).unwrap())
        .collect()
}

#[test]
fn each_line_is_a_json_object_with_the_log_table_fields() {
    let buffer = Buffer::default();
    let subscriber = tracing_subscriber::registry().with(layer(buffer.clone()));
    tracing::subscriber::with_default(subscriber, || {
        let span = tracing::info_span!("request", request_id = "0193");
        span.in_scope(|| {
            tracing::info!(
                method = "GET",
                route = "/health/live",
                status = 200,
                latency_ms = 3,
                "request completed"
            );
        });
    });
    let line = &lines(&buffer)[0];
    for field in [
        "timestamp",
        "level",
        "target",
        "message",
        "request_id",
        "method",
        "route",
        "status",
        "latency_ms",
    ] {
        assert!(line.get(field).is_some(), "missing {field} in {line}");
    }
    assert_eq!(line["version"], env!("CARGO_PKG_VERSION"));
    assert_eq!(line["level"], "INFO");
    assert!(line["timestamp"].as_str().unwrap().ends_with('Z'));
}

#[test]
fn debug_events_are_not_written() {
    let buffer = Buffer::default();
    let subscriber = tracing_subscriber::registry().with(layer(buffer.clone()));
    tracing::subscriber::with_default(subscriber, || tracing::debug!("hidden"));
    assert_eq!(lines(&buffer), Vec::<Value>::new());
}
