use super::*;

#[test]
fn each_action_has_its_own_name() {
    let names = [
        AuditAction::SetupLinkCreated,
        AuditAction::PasswordSet,
        AuditAction::SignInSucceeded,
        AuditAction::SignInWithRecoveryCode,
        AuditAction::SignInFailed,
        AuditAction::SignedOut,
        AuditAction::ExternalIdentityLinked,
        AuditAction::TotpEnabled,
        AuditAction::TotpDisabled,
        AuditAction::RecoveryCodesRegenerated,
        AuditAction::MusicWorkCreated,
        AuditAction::MusicWorkUpdated,
        AuditAction::ScoreFileUploaded,
    ]
    .map(AuditAction::as_str);
    assert_eq!(
        names,
        [
            "setup_link.created",
            "password.set",
            "sign_in.succeeded",
            "sign_in.succeeded_with_recovery_code",
            "sign_in.failed",
            "sign_out",
            "external_identity.linked",
            "totp.enabled",
            "totp.disabled",
            "recovery_codes.regenerated",
            "music_work.created",
            "music_work.updated",
            "score_file.uploaded"
        ]
    );
}
