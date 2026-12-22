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

#[test]
fn each_locale_parses_from_its_tag() {
    assert_eq!(Locale::ALL.map(Locale::as_str), ["zh-Hant-TW", "en"]);
    for locale in Locale::ALL {
        assert_eq!(Locale::parse(locale.as_str()), Some(locale));
    }
    assert_eq!(Locale::parse("zh"), None);
}
