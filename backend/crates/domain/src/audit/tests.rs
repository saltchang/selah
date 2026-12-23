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
        AuditAction::ExternalIdentityLinked,
        AuditAction::TotpEnabled,
        AuditAction::TotpDisabled,
        AuditAction::RecoveryCodesRegenerated,
        AuditAction::PasskeyRegistered,
        AuditAction::PasskeyRemoved,
        AuditAction::InvitationCreated,
        AuditAction::InvitationRevoked,
        AuditAction::InvitationResent,
        AuditAction::InvitationLinkCreated,
        AuditAction::InvitationAccepted,
        AuditAction::MusicWorkCreated,
        AuditAction::MusicWorkUpdated,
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
            "external_identity.linked",
            "totp.enabled",
            "totp.disabled",
            "recovery_codes.regenerated",
            "passkey.registered",
            "passkey.removed",
            "invitation.created",
            "invitation.revoked",
            "invitation.resent",
            "invitation.link_created",
            "invitation.accepted",
            "music_work.created",
            "music_work.updated",
            "score_file.uploaded",
            "version.updated",
            "person.created",
            "person.updated",
            "credit.added",
            "credit.removed"
        ]
    );
}
