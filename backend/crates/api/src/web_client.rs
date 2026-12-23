use std::path::{Path, PathBuf};
use std::sync::Arc;

use axum::body::Body;
use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::http::header::{ACCEPT_LANGUAGE, HeaderValue, IF_MODIFIED_SINCE, IF_NONE_MATCH, VARY};
use axum::response::{IntoResponse, Response};
use tower::ServiceExt;
use tower_http::services::ServeFile;

use crate::AppState;
use crate::identity;

/// The default locale of `@selah/i18n`, which the web client also uses when it supports no language of the browser.
const DEFAULT_LOCALE: &str = "zh-Hant-TW";

/// The first page at `/` and `/app-sign-in`: `index.html` for a browser with a session cookie, otherwise the
/// prerendered sign-in page of the path (docs/architecture/architecture.md#預先渲染的登入頁).
pub struct FirstPage {
    web_dir: PathBuf,
    /// The methods part of the sign-in page's file name, from `fileOf` in `frontend/apps/web/scripts/sign-in-pages.ts`.
    methods: String,
}

impl FirstPage {
    pub fn new(web_dir: &Path, state: &AppState) -> Self {
        let methods = [
            (state.sign_in_links.is_some(), "-link"),
            (state.passkeys.is_some(), "-passkey"),
            (state.google.is_some(), "-google"),
        ]
        .into_iter()
        .filter_map(|(is_offered, part)| is_offered.then_some(part))
        .collect();
        Self {
            web_dir: web_dir.to_owned(),
            methods,
        }
    }

    fn file(&self, headers: &HeaderMap, path: &str) -> PathBuf {
        if identity::has_session_cookie(headers) {
            return self.web_dir.join("index.html");
        }
        let locale = headers
            .get(ACCEPT_LANGUAGE)
            .and_then(|value| value.to_str().ok())
            .and_then(locale_of)
            .unwrap_or(DEFAULT_LOCALE);
        let page = if path == "/app-sign-in" { "-app" } else { "" };
        self.web_dir
            .join(format!("sign-in/{locale}{}{page}.html", self.methods))
    }
}

pub async fn serve(State(page): State<Arc<FirstPage>>, mut request: Request) -> Response {
    let file = page.file(request.headers(), request.uri().path());
    // The browser's validators belong to whichever page it kept, which may not be the file chosen now.
    for validator in [IF_MODIFIED_SINCE, IF_NONE_MATCH] {
        request.headers_mut().remove(validator);
    }
    let mut response = match ServeFile::new(file).oneshot(request).await {
        Ok(response) => response.map(Body::new),
        Err(never) => match never {},
    };
    response
        .headers_mut()
        .insert(VARY, HeaderValue::from_static("cookie, accept-language"));
    response.into_response()
}

/// The supported locale of the language that `Accept-Language` prefers most, like `pickLocale` of `@selah/i18n`. The web
/// client keeps the locale of the page it gets.
fn locale_of(accept_language: &str) -> Option<&'static str> {
    let mut ranges: Vec<(&str, f32)> = accept_language
        .split(',')
        .filter_map(|range| {
            let mut parts = range.split(';').map(str::trim);
            let tag = parts.next()?;
            let quality = parts
                .find_map(|parameter| parameter.strip_prefix("q="))
                .map_or(Some(1.0), |value| value.parse().ok())?;
            (quality > 0.0).then_some((tag, quality))
        })
        .collect();
    ranges.sort_by(|(_, a), (_, b)| b.total_cmp(a));
    ranges.into_iter().find_map(|(tag, _)| supported(tag))
}

/// A `zh` tag's script decides; without one, a Traditional Chinese region means `Hant`, as in the likely subtags of CLDR.
fn supported(tag: &str) -> Option<&'static str> {
    let tag = tag.to_ascii_lowercase();
    let mut subtags = tag.split(['-', '_']);
    match subtags.next()? {
        "en" => Some("en"),
        "zh" => {
            let subtags: Vec<&str> = subtags.collect();
            let script = subtags.iter().find(|subtag| matches!(**subtag, "hans" | "hant"));
            let traditional = script.map_or_else(
                || subtags.iter().any(|subtag| matches!(*subtag, "tw" | "hk" | "mo")),
                |script| *script == "hant",
            );
            traditional.then_some("zh-Hant-TW")
        }
        _ => None,
    }
}
