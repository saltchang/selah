use std::collections::{HashMap, VecDeque};
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, SystemTime};

use domain::identity::Email;

/// Counts the tries of each email: at most `limit` in `window`.
// shortcut: kept in memory, so a second API server counts on its own (operations.md#發行與部署 rule 5); no limit per client IP yet.
pub(super) struct Throttle {
    limit: usize,
    window: Duration,
    tries: Mutex<HashMap<Email, VecDeque<SystemTime>>>,
}

impl Throttle {
    pub(super) fn new(limit: usize, window: Duration) -> Self {
        Self {
            limit,
            window,
            tries: Mutex::default(),
        }
    }

    /// Counts one try of the email, or returns how long the email must wait.
    pub(super) fn admit(&self, email: &Email, now: SystemTime) -> Result<(), Duration> {
        let mut tries = self.tries.lock().unwrap_or_else(PoisonError::into_inner);
        let age = |at: &SystemTime| now.duration_since(*at).unwrap_or_default();
        tries.retain(|_, times| {
            times.retain(|at| age(at) < self.window);
            !times.is_empty()
        });
        let times = tries.entry(email.clone()).or_default();
        if times.len() < self.limit {
            times.push_back(now);
            return Ok(());
        }
        Err(times
            .front()
            .map_or(self.window, |oldest| self.window.saturating_sub(age(oldest))))
    }

    /// Stops counting the try admitted at `at`, because it succeeded.
    pub(super) fn forgive(&self, email: &Email, at: SystemTime) {
        let mut tries = self.tries.lock().unwrap_or_else(PoisonError::into_inner);
        let Some(times) = tries.get_mut(email) else { return };
        if let Some(index) = times.iter().position(|time| *time == at) {
            times.remove(index);
        }
    }
}
