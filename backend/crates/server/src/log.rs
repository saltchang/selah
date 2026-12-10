use json_subscriber::JsonLayer;
use tracing_subscriber::Layer;
use tracing_subscriber::filter::LevelFilter;
use tracing_subscriber::fmt::MakeWriter;
use tracing_subscriber::fmt::time::UtcTime;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::registry::LookupSpan;
use tracing_subscriber::util::SubscriberInitExt;

/// One JSON object per line with the fields of `docs/architecture/operations.md#log`.
pub fn layer<S, W>(make_writer: W) -> impl Layer<S>
where
    S: tracing::Subscriber + for<'span> LookupSpan<'span>,
    W: for<'writer> MakeWriter<'writer> + Send + Sync + 'static,
{
    let mut layer = JsonLayer::new(make_writer);
    layer.with_timer("timestamp", UtcTime::rfc_3339());
    layer.with_level("level");
    layer.with_target("target");
    layer.with_flattened_event();
    layer.with_top_level_flattened_current_span();
    layer.add_static_field("version", serde_json::json!(env!("CARGO_PKG_VERSION")));
    layer.with_filter(LevelFilter::INFO)
}

pub fn init<W>(make_writer: W)
where
    W: for<'writer> MakeWriter<'writer> + Send + Sync + 'static,
{
    tracing_subscriber::registry().with(layer(make_writer)).init();
}

#[cfg(test)]
mod tests;
