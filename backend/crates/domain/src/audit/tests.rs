use super::*;

#[test]
fn each_action_has_its_own_name() {
    let names = [
        AuditAction::SetupLinkCreated,
        AuditAction::PasswordSet,
        AuditAction::SignInSucceeded,
        AuditAction::SignInFailed,
        AuditAction::SignedOut,
        AuditAction::ExternalIdentityLinked,
        AuditAction::MusicWorkCreated,
        AuditAction::MusicWorkUpdated,
        AuditAction::ScoreFileUploaded,
        AuditAction::VersionUpdated { renumbered: None },
    ]
    .map(AuditAction::as_str);
    assert_eq!(
        names,
        [
            "setup_link.created",
            "password.set",
            "sign_in.succeeded",
            "sign_in.failed",
            "sign_out",
            "external_identity.linked",
            "music_work.created",
            "music_work.updated",
            "score_file.uploaded",
            "version.updated"
        ]
    );
}
