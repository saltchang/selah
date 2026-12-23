use super::*;

#[test]
fn six_digits_are_a_totp_code() {
    for raw in ["012345", " 012 345\n", "012-345"] {
        assert_eq!(
            SecondFactorCode::parse(raw),
            Ok(SecondFactorCode::Totp(TotpCode("012345".to_owned()))),
            "{raw:?}"
        );
    }
}

#[test]
fn sixteen_base32_characters_are_a_recovery_code() {
    for raw in ["ab0c-d3ef-gh4j-km5n", "AB0C D3EF GH4J KM5N", "ab0cd3efgh4jkm5n"] {
        assert_eq!(
            SecondFactorCode::parse(raw),
            Ok(SecondFactorCode::Recovery(RecoveryCode("ab0cd3efgh4jkm5n".to_owned()))),
            "{raw}"
        );
    }
}

#[test]
fn other_text_is_no_code() {
    for raw in [
        "",
        "12345",
        "1234567",
        "12345a",
        "１２３４５６",
        "ab0c-d3ef-gh4j-km5",
        "ab0c-d3ef-gh4j-km5nn",
        "ab0c-d3ef-gh4j-km5l",
        "ab0c-d3ef-gh4j-km5!",
    ] {
        assert_eq!(
            SecondFactorCode::parse(raw),
            Err(IdentityError::InvalidSecondFactorCode),
            "{raw}"
        );
    }
}

#[test]
fn a_random_recovery_code_reads_as_four_groups_and_parses_again() {
    let code = RecoveryCode::from_random([0, 1, 2, 9, 10, 17, 18, 19, 20, 21, 22, 27, 31, 32, 63, 255]);
    assert_eq!(code.expose(), "0129ahjkmnpvz0zz");
    assert_eq!(code.grouped(), "0129-ahjk-mnpv-z0zz");
    assert_eq!(
        SecondFactorCode::parse(&code.grouped()),
        Ok(SecondFactorCode::Recovery(code))
    );
}

#[test]
fn debug_does_not_print_a_code() {
    let printed = ["012345", "ab0c-d3ef-gh4j-km5n"].map(|raw| format!("{:?}", SecondFactorCode::parse(raw).unwrap()));
    assert_eq!(printed, ["Totp(TotpCode(…))", "Recovery(RecoveryCode(…))"]);
}

#[test]
fn a_totp_code_exposes_its_digits() {
    let Ok(SecondFactorCode::Totp(code)) = SecondFactorCode::parse("012 345") else {
        panic!("012 345 is a TOTP code");
    };
    assert_eq!(code.expose(), "012345");
}
