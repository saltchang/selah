use super::*;

fn response(error: AppError) -> Response {
    Problem::from(error).into_response()
}

#[test]
fn each_identity_error_maps_to_its_status() {
    let statuses = [
        AppError::NotFound,
        AppError::Unauthenticated,
        AppError::SessionRevoked,
        AppError::Conflict,
        AppError::RateLimited(Duration::from_secs(1)),
    ]
    .map(|error| response(error).status());
    assert_eq!(
        statuses,
        [
            StatusCode::NOT_FOUND,
            StatusCode::UNAUTHORIZED,
            StatusCode::UNAUTHORIZED,
            StatusCode::CONFLICT,
            StatusCode::TOO_MANY_REQUESTS
        ]
    );
}

#[test]
fn a_rate_limit_tells_the_seconds_to_wait_rounded_up() {
    let response = response(AppError::RateLimited(Duration::from_millis(599_001)));
    assert_eq!(response.headers()[header::RETRY_AFTER], "600");
}

#[test]
fn only_a_rate_limit_carries_retry_after() {
    assert!(
        !response(AppError::Unauthenticated)
            .headers()
            .contains_key(header::RETRY_AFTER)
    );
}
