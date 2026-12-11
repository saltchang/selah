const MAX_CHARS: usize = 255;

/// The value of an `Idempotency-Key` header: 1 to 255 visible ASCII characters. A client sends the same key when it
/// sends a request again, so the server makes the change once.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct IdempotencyKey(String);

impl IdempotencyKey {
    #[must_use]
    pub fn parse(raw: &str) -> Option<Self> {
        let visible = raw.bytes().all(|byte| byte.is_ascii_graphic());
        (!raw.is_empty() && raw.len() <= MAX_CHARS && visible).then(|| Self(raw.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
