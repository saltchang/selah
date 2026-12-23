use std::collections::BTreeSet;

use application::idempotency::IdempotencyKey;
use application::page::{Limit, PageRequest};
use axum::http::HeaderMap;
use unicode_normalization::UnicodeNormalization;
use uuid::Uuid;

use crate::problem::{FieldError, Problem};

const IDEMPOTENCY_KEY: &str = "idempotency-key";

pub fn idempotency_key(headers: &HeaderMap) -> Result<Option<IdempotencyKey>, Problem> {
    let Some(value) = headers.get(IDEMPOTENCY_KEY) else {
        return Ok(None);
    };
    value
        .to_str()
        .ok()
        .and_then(IdempotencyKey::parse)
        .map(Some)
        .ok_or_else(|| Problem::validation(vec![FieldError::invalid(IDEMPOTENCY_KEY)]))
}

/// The text in Unicode NFC (docs/architecture/security.md#輸入驗證).
pub fn nfc(text: &str) -> String {
    text.nfc().collect()
}

/// The page that the query parameters `limit` and `cursor` ask for. `key` turns the cursor's ID into the list's key.
pub fn page_request<K>(parameters: Vec<(String, String)>, key: fn(Uuid) -> K) -> Result<PageRequest<K>, Problem> {
    keyed_page_request(parameters, |cursor| Uuid::parse_str(cursor).ok().map(key))
}

/// The page that the query parameters `limit` and `cursor` ask for. `key` reads the list's key from the cursor.
pub fn keyed_page_request<K>(
    parameters: Vec<(String, String)>,
    key: impl Fn(&str) -> Option<K>,
) -> Result<PageRequest<K>, Problem> {
    let mut request = PageRequest {
        after: None,
        limit: Limit::MAX,
    };
    let mut seen = BTreeSet::new();
    let errors: Vec<FieldError> = parameters
        .into_iter()
        .filter_map(|(name, value)| {
            let applied = match name.as_str() {
                "limit" | "cursor" if !seen.insert(name.clone()) => Err("duplicate"),
                "limit" => value
                    .parse()
                    .ok()
                    .and_then(Limit::new)
                    .map(|limit| request.limit = limit)
                    .ok_or("invalid"),
                "cursor" => key(&value).map(|key| request.after = Some(key)).ok_or("invalid"),
                _ => Err("unknown"),
            };
            applied.err().map(|code| FieldError {
                pointer: format!("/{}", name.replace('~', "~0").replace('/', "~1")),
                code,
            })
        })
        .collect();
    if errors.is_empty() {
        Ok(request)
    } else {
        Err(Problem::validation(errors))
    }
}
