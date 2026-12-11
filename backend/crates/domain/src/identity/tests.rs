use super::*;

#[test]
fn an_email_is_trimmed_and_lowercased() {
    assert_eq!(
        Email::parse(" Admin@Example.ORG ").map(|email| email.as_str().to_owned()),
        Ok("admin@example.org".to_owned())
    );
}

#[test]
fn an_email_needs_one_at_sign_between_two_parts() {
    for raw in ["", "admin", "@example.org", "admin@", "a@b@example.org"] {
        assert_eq!(Email::parse(raw), Err(IdentityError::InvalidEmail), "{raw}");
    }
}

#[test]
fn an_email_rejects_whitespace_and_control_characters() {
    for raw in ["ad min@example.org", "admin@exam\u{0}ple.org"] {
        assert_eq!(Email::parse(raw), Err(IdentityError::InvalidEmail), "{raw:?}");
    }
}

#[test]
fn an_email_holds_at_most_254_characters() {
    let domain = "@example.org";
    assert!(Email::parse(&format!("{}{domain}", "a".repeat(254 - domain.len()))).is_ok());
    assert_eq!(
        Email::parse(&format!("{}{domain}", "a".repeat(255 - domain.len()))),
        Err(IdentityError::InvalidEmail)
    );
}

#[test]
fn a_password_holds_12_to_128_characters() {
    let lengths = [11, 12, 128, 129];
    assert_eq!(
        lengths.map(|length| Password::parse("密".repeat(length)).is_ok()),
        [false, true, true, false]
    );
}

#[test]
fn a_password_keeps_its_whitespace() {
    let password = Password::parse(" correct horse ".to_owned()).unwrap();
    assert_eq!(password.expose(), " correct horse ");
}

#[test]
fn a_token_is_64_lowercase_hex_characters() {
    let valid = "0123456789abcdef".repeat(4);
    assert_eq!(Token::parse(valid.clone()).unwrap().expose(), valid);
    for raw in [
        valid.to_uppercase(),
        valid[1..].to_owned(),
        format!("{valid}0"),
        "g".repeat(64),
    ] {
        assert_eq!(
            Token::parse(raw.clone()).err(),
            Some(IdentityError::InvalidToken),
            "{raw}"
        );
    }
}

#[test]
fn debug_output_hides_a_password_and_a_token() {
    let password = Password::parse("correct horse battery".to_owned()).unwrap();
    let token = Token::parse("ab".repeat(32)).unwrap();
    assert_eq!(format!("{password:?} {token:?}"), "Password(…) Token(…)");
}

#[test]
fn a_code_verifier_holds_43_to_128_unreserved_characters() {
    for length in [43, 128] {
        assert!(
            CodeVerifier::parse("aZ0-._~".repeat(19)[..length].to_owned()).is_ok(),
            "{length}"
        );
    }
    for raw in ["a".repeat(42), "a".repeat(129), format!("{}+", "a".repeat(42))] {
        assert_eq!(
            CodeVerifier::parse(raw.clone()).err(),
            Some(IdentityError::InvalidCodeVerifier),
            "{raw}"
        );
    }
}

#[test]
fn a_code_verifier_is_not_printed() {
    let verifier = CodeVerifier::parse("a".repeat(43)).unwrap();
    assert_eq!(format!("{verifier:?}"), "CodeVerifier(…)");
    assert_eq!(verifier.expose(), "a".repeat(43));
}

#[test]
fn clients_store_their_names() {
    assert_eq!(Client::Web.as_str(), "web");
    assert_eq!(Client::App.as_str(), "app");
}
