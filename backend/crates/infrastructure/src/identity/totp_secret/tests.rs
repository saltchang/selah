use std::collections::HashSet;
use std::time::Duration;

use domain::identity::SecondFactorCode;

use super::*;

/// The secret of the test vectors in RFC 6238, appendix B.
const RFC_SECRET: &[u8; 20] = b"12345678901234567890";

fn key(digit: &str) -> TotpKey {
    TotpKey::parse(&digit.repeat(64)).unwrap()
}

fn secrets() -> SealedTotpSecrets {
    SealedTotpSecrets::new(&key("a"))
}

fn member(id: u128) -> MemberId {
    MemberId::new(uuid::Uuid::from_u128(id))
}

fn code(raw: &str) -> TotpCode {
    let Ok(SecondFactorCode::Totp(code)) = SecondFactorCode::parse(raw) else {
        panic!("{raw} is a TOTP code");
    };
    code
}

fn at(seconds: u64) -> SystemTime {
    SystemTime::UNIX_EPOCH + Duration::from_secs(seconds)
}

fn sealed_rfc_secret() -> Vec<u8> {
    let nonce = [1; NONCE_BYTES];
    let member = member(1).as_uuid();
    let payload = Payload {
        msg: RFC_SECRET,
        aad: member.as_bytes(),
    };
    let ciphertext = secrets().cipher.encrypt(&XNonce::from(nonce), payload).unwrap();
    [&[FORMAT], nonce.as_slice(), &ciphertext].concat()
}

#[test]
fn a_key_is_64_hex_characters() {
    assert_eq!(key("a").0, [0xaa; 32]);
    assert_eq!(TotpKey::parse(&format!("{}0f", "0".repeat(62))).unwrap().0[31], 15);
    for raw in ["", "secret", &"a".repeat(63), &"g".repeat(64)] {
        assert!(TotpKey::parse(raw).is_none(), "{raw}");
    }
}

#[test]
fn the_codes_of_rfc_6238_belong_to_their_time_step() {
    let sealed = sealed_rfc_secret();
    for (seconds, raw) in [(59, "287082"), (1_111_111_109, "081804"), (20_000_000_000, "353130")] {
        let step = i64::try_from(seconds / 30).unwrap();
        let found = |now| secrets().time_step(member(1), &sealed, &code(raw), at(now)).unwrap();
        assert_eq!(found(seconds), Some(step));
        assert_eq!(found(seconds - 30), Some(step), "a clock 30 seconds behind");
        assert_eq!(found(seconds + 30), Some(step), "a clock 30 seconds ahead");
        assert_eq!(found(seconds + 60), None);
        assert_eq!(
            secrets().time_step(member(1), &sealed, &code("000000"), at(seconds)),
            Ok(None)
        );
    }
}

#[test]
fn a_new_secret_is_encrypted_and_its_uri_holds_it() {
    let NewSecret { secret, sealed } = secrets().generate(member(1)).unwrap();
    assert_eq!(secret.len(), 32);
    assert_eq!((sealed.len(), sealed[0]), (61, 1));
    let opened = secrets().open(member(1), &sealed).unwrap();
    assert_eq!(Secret::from(opened.clone()).to_base32(), secret);
    assert!(!sealed.windows(opened.len()).any(|window| window == opened));
    assert_ne!(secrets().generate(member(1)).unwrap().secret, secret);
    assert_eq!(
        secrets().uri(&secret, &Email::parse("member@example.org").unwrap()),
        Ok(format!(
            "otpauth://totp/selah:member%40example.org?secret={secret}&issuer=selah"
        ))
    );
}

#[test]
fn a_secret_opens_only_with_its_key_for_its_member() {
    let sealed = secrets().generate(member(1)).unwrap().sealed;
    let other_key = SealedTotpSecrets::new(&key("b"));
    let other_format = [&[2], &sealed[1..]].concat();
    for (secrets, owner, sealed) in [
        (&other_key, 1, sealed.as_slice()),
        (&secrets(), 2, &sealed),
        (&secrets(), 1, &other_format),
        (&secrets(), 1, &sealed[1..]),
        (&secrets(), 1, &[]),
    ] {
        assert!(matches!(
            secrets.time_step(member(owner), sealed, &code("000000"), at(0)),
            Err(AppError::Unexpected(_))
        ));
    }
}

#[test]
fn an_unreadable_secret_has_no_uri() {
    assert!(
        secrets()
            .uri("not base32!", &Email::parse("member@example.org").unwrap())
            .is_err()
    );
}

#[test]
fn recovery_codes_differ_and_are_stored_as_a_hash() {
    let codes: Vec<RecoveryCode> = (0..10).map(|_| secrets().recovery_code().unwrap()).collect();
    let hashes: HashSet<TokenHash> = codes.iter().map(|code| secrets().hash_recovery_code(code)).collect();
    assert_eq!(hashes.len(), 10);
    assert!(
        !hashes
            .iter()
            .any(|hash| hash.0.starts_with(codes[0].expose().as_bytes()))
    );
}
