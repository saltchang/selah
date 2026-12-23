use domain::library::{Bpm, Language, LibraryError, MusicalKey, ScoreType, ThemeName, TimeSignature};
use domain::search::{InvalidSearch, ResultType, SearchFilters, SearchQuery, SearchText};

use crate::problem::{FieldError, Problem};
use crate::request::{nfc, single};

type Parameters = Vec<(String, String)>;

/// Takes what to search for out of the query parameters, by the rules of the library's own values. The others stay.
pub fn search_query(parameters: &mut Parameters) -> Result<SearchQuery, Problem> {
    let mut take = |name: &str| -> Parameters { parameters.extract_if(.., |(other, _)| other == name).collect() };
    let text = optional(&take("q"), "/q", SearchText::parse)?;
    let only = optional(&take("type"), "/type", |name| ResultType::parse(name).ok_or(()))?;
    let filters = SearchFilters {
        keys: each(&take("key"), "/key", |raw| {
            MusicalKey::parse(raw).map(|key| key.as_str().to_owned())
        })?,
        time_signatures: each(&take("time_signature"), "/time_signature", |raw| {
            TimeSignature::parse(raw).map(|time_signature| time_signature.to_string())
        })?,
        languages: each(&take("language"), "/language", |raw| {
            Language::parse(raw).map(|language| language.as_str().to_owned())
        })?,
        score_types: each(&take("score_type"), "/score_type", |raw| {
            ScoreType::parse(raw).map(|kind| kind.as_str().to_owned()).ok_or(())
        })?,
        min_bpm: optional(&take("min_bpm"), "/min_bpm", beats)?,
        max_bpm: optional(&take("max_bpm"), "/max_bpm", beats)?,
        themes: each(&take("theme"), "/theme", |raw| {
            ThemeName::parse(raw).map(|theme| theme.as_str().to_owned())
        })?,
    };
    SearchQuery::new(text, only, filters).map_err(|error| {
        invalid(match error {
            InvalidSearch::Empty => "/q",
            InvalidSearch::BpmOrder => "/max_bpm",
        })
    })
}

fn beats(raw: &str) -> Result<u16, LibraryError> {
    let bpm = raw.parse().map_err(|_| LibraryError::InvalidBpm)?;
    Bpm::new(bpm).map(Bpm::get)
}

fn invalid(pointer: &str) -> Problem {
    Problem::validation(vec![FieldError::invalid(pointer)])
}

fn optional<T, E>(
    parameters: &[(String, String)],
    pointer: &str,
    parse: impl Fn(&str) -> Result<T, E>,
) -> Result<Option<T>, Problem> {
    if parameters.is_empty() {
        return Ok(None);
    }
    single(parameters, pointer, parse).map(Some)
}

fn each<E>(
    parameters: &[(String, String)],
    pointer: &str,
    parse: impl Fn(&str) -> Result<String, E>,
) -> Result<Vec<String>, Problem> {
    let values = parameters.iter().map(|(_, text)| parse(&nfc(text)));
    values.collect::<Result<_, E>>().map_err(|_| invalid(pointer))
}
