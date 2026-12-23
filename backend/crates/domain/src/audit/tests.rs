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
        AuditAction::InvitationCreated,
        AuditAction::InvitationRevoked,
        AuditAction::InvitationResent,
        AuditAction::InvitationLinkCreated,
        AuditAction::InvitationAccepted,
        AuditAction::MusicWorkCreated,
        AuditAction::MusicWorkUpdated,
        AuditAction::ThemeAdded,
        AuditAction::ThemeRemoved,
        AuditAction::ScriptureReferenceAdded,
        AuditAction::ScriptureReferenceRemoved,
        AuditAction::RelatedWorkAdded,
        AuditAction::RelatedWorkRemoved,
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
            "invitation.created",
            "invitation.revoked",
            "invitation.resent",
            "invitation.link_created",
            "invitation.accepted",
            "music_work.created",
            "music_work.updated",
            "music_work.theme_added",
            "music_work.theme_removed",
            "music_work.scripture_reference_added",
            "music_work.scripture_reference_removed",
            "music_work.related_work_added",
            "music_work.related_work_removed",
            "score_file.uploaded",
            "version.updated"
        ]
    );
}
