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
fn a_passkey_name_is_trimmed_and_holds_1_to_100_printable_characters() {
    assert_eq!(
        PasskeyName::parse(" 平板 ").map(|name| name.as_str().to_owned()),
        Ok("平板".to_owned())
    );
    assert!(PasskeyName::parse(&"鍵".repeat(100)).is_ok());
    for raw in [String::new(), " ".to_owned(), "鍵".repeat(101), "a\u{0}b".to_owned()] {
        assert_eq!(
            PasskeyName::parse(&raw),
            Err(IdentityError::InvalidPasskeyName),
            "{raw:?}"
        );
    }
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
fn a_display_name_is_trimmed_and_holds_1_to_100_characters() {
    assert_eq!(DisplayName::parse(" 王小明 ").unwrap().as_str(), "王小明");
    assert!(DisplayName::parse(&"王".repeat(100)).is_ok());
    for invalid in ["", "  ", "a\nb", &"王".repeat(101)] {
        assert_eq!(DisplayName::parse(invalid), Err(IdentityError::InvalidDisplayName));
    }
}

#[test]
fn only_a_pending_invitation_expires() {
    let expires_at = SystemTime::UNIX_EPOCH + INVITATION_LIFETIME;
    let before = expires_at - Duration::from_secs(1);
    assert_eq!(
        InvitationStatus::Pending.at(before, expires_at),
        InvitationStatus::Pending
    );
    assert_eq!(
        InvitationStatus::Pending.at(expires_at, expires_at),
        InvitationStatus::Expired
    );
    for closed in [InvitationStatus::Accepted, InvitationStatus::Revoked] {
        assert_eq!(closed.at(expires_at, expires_at), closed);
    }
}

#[test]
fn each_invitation_and_mail_status_parses_from_its_name() {
    for status in InvitationStatus::ALL {
        assert_eq!(InvitationStatus::parse(status.as_str()), Some(status));
    }
    for status in MailStatus::ALL {
        assert_eq!(MailStatus::parse(status.as_str()), Some(status));
    }
    assert_eq!(InvitationStatus::parse("sent"), None);
    assert_eq!(MailStatus::parse("pending"), None);
}

#[test]
fn a_deployment_requires_mfa_of_administrators_and_editors_or_of_nobody() {
    assert_eq!(MfaPolicy::Required.roles(), [Role::Administrator, Role::Editor]);
    assert_eq!(MfaPolicy::Optional.roles(), []);
}
