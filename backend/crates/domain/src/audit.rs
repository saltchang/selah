use std::time::SystemTime;

use crate::shared::MemberId;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AuditAction {
    SetupLinkCreated,
    PasswordSet,
    SignInSucceeded,
    SignInFailed,
    SignedOut,
    ExternalIdentityLinked,
    InvitationCreated,
    InvitationRevoked,
    InvitationResent,
    InvitationLinkCreated,
    InvitationAccepted,
    MusicWorkCreated,
    MusicWorkUpdated,
    ScoreFileUploaded,
}

impl AuditAction {
    /// The name the activity log stores.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::SetupLinkCreated => "setup_link.created",
            Self::PasswordSet => "password.set",
            Self::SignInSucceeded => "sign_in.succeeded",
            Self::SignInFailed => "sign_in.failed",
            Self::SignedOut => "sign_out",
            Self::ExternalIdentityLinked => "external_identity.linked",
            Self::InvitationCreated => "invitation.created",
            Self::InvitationRevoked => "invitation.revoked",
            Self::InvitationResent => "invitation.resent",
            Self::InvitationLinkCreated => "invitation.link_created",
            Self::InvitationAccepted => "invitation.accepted",
            Self::MusicWorkCreated => "music_work.created",
            Self::MusicWorkUpdated => "music_work.updated",
            Self::ScoreFileUploaded => "score_file.uploaded",
        }
    }
}

/// One record of the activity log. `member` is absent when a sign-in fails for an email that no member has. The store
/// that writes the record with a change records the changed resource as its target.
// shortcut: no detail, such as the old and the new catalog number; add it with the first action that needs one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AuditEvent {
    pub member: Option<MemberId>,
    pub action: AuditAction,
    pub occurred_at: SystemTime,
}

#[cfg(test)]
mod tests;
