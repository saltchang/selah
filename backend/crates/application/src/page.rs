const MAX_LIMIT: u8 = 50;

/// How many items a page holds: 1 to 50.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Limit(u8);

impl Limit {
    pub const MAX: Self = Self(MAX_LIMIT);

    #[must_use]
    pub fn new(value: u64) -> Option<Self> {
        u8::try_from(value)
            .ok()
            .filter(|value| (1..=MAX_LIMIT).contains(value))
            .map(Self)
    }

    #[must_use]
    pub fn get(self) -> usize {
        usize::from(self.0)
    }
}

/// Asks for the items after the cursor `after`, which is the key of the last item of the page before.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PageRequest<K> {
    pub after: Option<K>,
    pub limit: Limit,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Page<T> {
    pub items: Vec<T>,
    pub has_more: bool,
}

impl<T> Page<T> {
    /// Builds a page from up to `limit + 1` rows: the extra row only tells that another page exists.
    #[must_use]
    pub fn from_lookahead(mut rows: Vec<T>, limit: Limit) -> Self {
        let has_more = rows.len() > limit.get();
        rows.truncate(limit.get());
        Self { items: rows, has_more }
    }
}

#[cfg(test)]
mod tests;
