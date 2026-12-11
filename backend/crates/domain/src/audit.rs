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
        }
    }
}

/// One record of the activity log. `member` is absent when a sign-in fails for an email that no member has.
// shortcut: no target and no detail; add them with the first action that changes another resource.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AuditEvent {
    pub member: Option<MemberId>,
    pub action: AuditAction,
    pub occurred_at: SystemTime,
}

#[cfg(test)]
mod tests;
