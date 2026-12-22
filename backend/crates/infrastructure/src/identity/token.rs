use std::fmt::Write;

use application::identity::TokenSource;
use aws_lc_rs::digest::{SHA256, digest};
use aws_lc_rs::rand::fill;
use domain::identity::{CodeChallenge, CodeVerifier, Token, TokenHash};

const TOKEN_BYTES: usize = 32;

/// Tokens from the operating system's random number generator, hashed with SHA-256.
pub struct RandomTokens;

impl TokenSource for RandomTokens {
    /// # Panics
    ///
    /// Panics when the operating system gives no random bytes, because no safe token exists then.
    #[expect(
        clippy::expect_used,
        reason = "a token that is not random would let anyone guess a session"
    )]
    fn generate(&self) -> Token {
        let mut bytes = [0_u8; TOKEN_BYTES];
        fill(&mut bytes).expect("the operating system gives random bytes");
        let hex = bytes.iter().fold(String::new(), |mut hex, byte| {
            let _ = write!(hex, "{byte:02x}");
            hex
        });
        Token::parse(hex).expect("64 hex characters are a token")
    }

    fn hash(&self, token: &Token) -> TokenHash {
        TokenHash(sha256(token.expose()))
    }

    fn challenge(&self, verifier: &CodeVerifier) -> CodeChallenge {
        CodeChallenge(sha256(verifier.expose()))
    }
}

pub(super) fn sha256(text: &str) -> [u8; 32] {
    let mut hash = [0_u8; 32];
    hash.copy_from_slice(digest(&SHA256, text.as_bytes()).as_ref());
    hash
}
