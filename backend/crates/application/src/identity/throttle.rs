use std::collections::{HashMap, VecDeque};
use std::hash::Hash;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, SystemTime};

/// Counts the tries of each key, such as an email or a client address: at most `limit` in `window`.
// shortcut: kept in memory, so a second API server counts on its own (operations.md#發行與部署 rule 5).
pub struct Throttle<K> {
    limit: usize,
    window: Duration,
    tries: Mutex<HashMap<K, VecDeque<SystemTime>>>,
}

impl<K: Hash + Eq + Clone> Throttle<K> {
    #[must_use]
    pub fn new(limit: usize, window: Duration) -> Self {
        Self {
            limit,
            window,
            tries: Mutex::default(),
        }
    }

    /// Counts one try of the key, or returns how long the key must wait.
    ///
    /// # Errors
    ///
    /// Returns the wait when the key already has `limit` tries in `window`.
    pub fn admit(&self, key: &K, now: SystemTime) -> Result<(), Duration> {
        let mut tries = self.tries.lock().unwrap_or_else(PoisonError::into_inner);
        let age = |at: &SystemTime| now.duration_since(*at).unwrap_or_default();
        tries.retain(|_, times| {
            times.retain(|at| age(at) < self.window);
            !times.is_empty()
        });
        let times = tries.entry(key.clone()).or_default();
        if times.len() < self.limit {
            times.push_back(now);
            return Ok(());
        }
        Err(times
            .front()
            .map_or(self.window, |oldest| self.window.saturating_sub(age(oldest))))
    }

    /// Stops counting the try admitted at `at`, because it succeeded.
    pub(super) fn forgive(&self, key: &K, at: SystemTime) {
        let mut tries = self.tries.lock().unwrap_or_else(PoisonError::into_inner);
        let Some(times) = tries.get_mut(key) else { return };
        if let Some(index) = times.iter().position(|time| *time == at) {
            times.remove(index);
        }
    }
}
