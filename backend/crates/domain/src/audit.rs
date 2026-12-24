use std::time::SystemTime;

use crate::shared::{MemberId, PersonId};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AuditAction {
    SetupLinkCreated,
    PasswordSet,
    SignInSucceeded,
    /// The member entered a recovery code instead of a TOTP code.
    SignInWithRecoveryCode,
    SignInFailed,
    SignedOut,
    /// The member verified their identity again in a session that goes on.
    ReauthenticationSucceeded,
    ReauthenticationFailed,
    ExternalIdentityLinked,
    TotpEnabled,
    TotpDisabled,
    RecoveryCodesRegenerated,
    PasskeyRegistered,
    PasskeyRemoved,
    /// An administrator removed the MFA of another member, who is the target of the record.
    MfaReset,
    InvitationCreated,
    InvitationRevoked,
    InvitationResent,
    InvitationLinkCreated,
    InvitationAccepted,
    MusicWorkCreated,
    MusicWorkUpdated,
    MusicWorkDeleted,
    ThemeAdded,
    ThemeRemoved,
    ScriptureReferenceAdded,
    ScriptureReferenceRemoved,
    RelatedWorkAdded,
    RelatedWorkRemoved,
    ScoreFileUploaded,
    VersionCreated,
    /// `renumbered` holds the old and the new catalog number when the change gave the version another one.
    VersionUpdated {
        renumbered: Option<(u32, u32)>,
    },
    VersionDeleted,
    PersonCreated,
    PersonUpdated,
    /// `role` is the name of the credit role. The target of the record is the music work or the version.
    CreditAdded {
        role: &'static str,
        person: PersonId,
    },
    CreditRemoved {
        role: &'static str,
        person: PersonId,
    },
}

impl AuditAction {
    /// The name the activity log stores.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::SetupLinkCreated => "setup_link.created",
            Self::PasswordSet => "password.set",
            Self::SignInSucceeded => "sign_in.succeeded",
            Self::SignInWithRecoveryCode => "sign_in.succeeded_with_recovery_code",
            Self::SignInFailed => "sign_in.failed",
            Self::SignedOut => "sign_out",
            Self::ReauthenticationSucceeded => "reauthentication.succeeded",
            Self::ReauthenticationFailed => "reauthentication.failed",
            Self::ExternalIdentityLinked => "external_identity.linked",
            Self::TotpEnabled => "totp.enabled",
            Self::TotpDisabled => "totp.disabled",
            Self::RecoveryCodesRegenerated => "recovery_codes.regenerated",
            Self::PasskeyRegistered => "passkey.registered",
            Self::PasskeyRemoved => "passkey.removed",
            Self::MfaReset => "mfa.reset",
            Self::InvitationCreated => "invitation.created",
            Self::InvitationRevoked => "invitation.revoked",
            Self::InvitationResent => "invitation.resent",
            Self::InvitationLinkCreated => "invitation.link_created",
            Self::InvitationAccepted => "invitation.accepted",
            Self::MusicWorkCreated => "music_work.created",
            Self::MusicWorkUpdated => "music_work.updated",
            Self::MusicWorkDeleted => "music_work.deleted",
            Self::ThemeAdded => "music_work.theme_added",
            Self::ThemeRemoved => "music_work.theme_removed",
            Self::ScriptureReferenceAdded => "music_work.scripture_reference_added",
            Self::ScriptureReferenceRemoved => "music_work.scripture_reference_removed",
            Self::RelatedWorkAdded => "music_work.related_work_added",
            Self::RelatedWorkRemoved => "music_work.related_work_removed",
            Self::ScoreFileUploaded => "score_file.uploaded",
            Self::VersionCreated => "version.created",
            Self::VersionUpdated { .. } => "version.updated",
            Self::VersionDeleted => "version.deleted",
            Self::PersonCreated => "person.created",
            Self::PersonUpdated => "person.updated",
            Self::CreditAdded { .. } => "credit.added",
            Self::CreditRemoved { .. } => "credit.removed",
        }
    }
}

/// One record of the activity log. `member` is absent when a sign-in fails for an email that no member has. The store
/// that writes the record with a change records the changed resource as its target.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AuditEvent {
    pub member: Option<MemberId>,
    pub action: AuditAction,
    pub occurred_at: SystemTime,
}

#[cfg(test)]
mod tests;
