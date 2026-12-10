use super::*;

#[test]
fn each_role_parses_from_its_name() {
    for role in Role::ALL {
        assert_eq!(Role::parse(role.as_str()), Some(role));
    }
}

#[test]
fn each_role_has_its_own_name() {
    assert_eq!(
        Role::ALL.map(Role::as_str),
        ["administrator", "editor", "contributor", "viewer"]
    );
}

#[test]
fn an_unknown_name_is_no_role() {
    assert_eq!(Role::parse("owner"), None);
}
