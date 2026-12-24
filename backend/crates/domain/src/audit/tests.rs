use uuid::Uuid;

use super::*;

#[test]
fn each_action_has_its_own_name() {
    let (role, person) = ("lyricist", PersonId::new(Uuid::nil()));
    let names = [
        AuditAction::SetupLinkCreated,
        AuditAction::PasswordSet,
        AuditAction::SignInSucceeded,
        AuditAction::SignInWithRecoveryCode,
        AuditAction::SignInFailed,
        AuditAction::SignedOut,
        AuditAction::ReauthenticationSucceeded,
        AuditAction::ReauthenticationFailed,
        AuditAction::ExternalIdentityLinked,
        AuditAction::TotpEnabled,
        AuditAction::TotpDisabled,
        AuditAction::RecoveryCodesRegenerated,
        AuditAction::PasskeyRegistered,
        AuditAction::PasskeyRemoved,
        AuditAction::MfaReset,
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
        AuditAction::PersonCreated,
        AuditAction::PersonUpdated,
        AuditAction::CreditAdded { role, person },
        AuditAction::CreditRemoved { role, person },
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
            "reauthentication.succeeded",
            "reauthentication.failed",
            "external_identity.linked",
            "totp.enabled",
            "totp.disabled",
            "recovery_codes.regenerated",
            "passkey.registered",
            "passkey.removed",
            "mfa.reset",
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
            "version.updated",
            "person.created",
            "person.updated",
            "credit.added",
            "credit.removed"
        ]
    );
}
