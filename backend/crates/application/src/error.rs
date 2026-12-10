use std::future::Future;
use std::pin::Pin;

/// A failure a use case reports. The `api` crate maps each variant to one problem type.
#[derive(Debug, PartialEq, Eq)]
pub enum AppError {
    /// A port's dependency, such as the database, did not answer.
    Unavailable(String),
    /// A port returned something no rule allows, such as an invalid row.
    Unexpected(String),
}

pub type PortFuture<'a, T> = Pin<Box<dyn Future<Output = Result<T, AppError>> + Send + 'a>>;
