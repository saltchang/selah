use std::sync::Mutex;

use domain::shared::Role;
use uuid::Uuid;

use super::*;
use crate::library::tests::{Fixed, actor};
use crate::tests::block_on;

/// Keeps what the use cases asked for.
#[derive(Default)]
struct Asked {
    lists: Mutex<Vec<(MemberId, usize)>>,
    records: Mutex<Vec<(MemberId, VersionId, SystemTime, usize)>>,
}

impl RecentVersionRepository for Asked {
    fn opened_by(&self, member: MemberId, count: usize) -> PortFuture<'_, Vec<RecentVersion>> {
        self.lists.lock().unwrap().push((member, count));
        Box::pin(async { Ok(Vec::new()) })
    }

    fn record(&self, member: MemberId, version: VersionId, at: SystemTime, keep: usize) -> PortFuture<'_, ()> {
        self.records.lock().unwrap().push((member, version, at, keep));
        Box::pin(async { Ok(()) })
    }
}

#[test]
fn a_member_lists_their_own_last_20_versions() {
    let repository = Asked::default();
    let member = actor(Role::Viewer);

    assert_eq!(block_on(list_recent_versions(&repository, member)), Ok(Vec::new()));
    assert_eq!(*repository.lists.lock().unwrap(), [(member.member, 20)]);
}

#[test]
fn an_opened_version_is_recorded_for_the_member_at_the_current_time() {
    let repository = Asked::default();
    let member = actor(Role::Viewer);
    let version = VersionId::new(Uuid::from_u128(7));

    assert_eq!(
        block_on(record_recent_version(&repository, &Fixed, member, version)),
        Ok(())
    );
    assert_eq!(
        *repository.records.lock().unwrap(),
        [(member.member, version, Fixed.now(), 20)]
    );
}
