//! Measures the time to hash one password with Argon2id, for the login latency target.

use argon2::password_hash::PasswordHasher;
use argon2::{Algorithm, Argon2, Params, Version};
use std::time::Instant;

fn main() {
    for (memory_kib, iterations) in [(19_456, 2), (47_104, 1), (65_536, 3)] {
        let params = Params::new(memory_kib, iterations, 1, None).unwrap();
        let hasher = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
        let mut times: Vec<f64> = (0..20)
            .map(|_| {
                let start = Instant::now();
                hasher.hash_password(b"correct horse battery staple").unwrap();
                start.elapsed().as_secs_f64() * 1000.0
            })
            .collect();
        times.sort_by(f64::total_cmp);
        println!("m={memory_kib} KiB t={iterations} p=1: p50 {:.1} ms, p95 {:.1} ms", times[10], times[18]);
    }
}
