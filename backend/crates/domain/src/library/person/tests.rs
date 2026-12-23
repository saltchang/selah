use super::*;

#[test]
fn a_name_is_trimmed_and_holds_1_to_200_printable_characters() {
    assert_eq!(PersonName::parse(" John Newton ").unwrap().as_str(), "John Newton");
    assert!(PersonName::parse(&"恩".repeat(200)).is_ok());
    for raw in ["", "  ", "a\nb", &"恩".repeat(201)] {
        assert_eq!(PersonName::parse(raw), Err(LibraryError::InvalidName), "{raw:?}");
    }
}

#[test]
fn a_target_has_only_its_own_roles() {
    let work = CreditTarget::MusicWork(MusicWorkId::new(Uuid::from_u128(1)));
    let version = CreditTarget::Version(VersionId::new(Uuid::from_u128(2)));
    let names = ["lyricist", "composer", "translator", "arranger", "singer"];
    assert_eq!(
        names.map(|name| work.role(name)),
        [Some(CreditRole::Lyricist), Some(CreditRole::Composer), None, None, None]
    );
    assert_eq!(
        names.map(|name| version.role(name)),
        [
            None,
            None,
            Some(CreditRole::Translator),
            Some(CreditRole::Arranger),
            None
        ]
    );
    assert_eq!(
        [work, version].map(CreditTarget::as_uuid),
        [Uuid::from_u128(1), Uuid::from_u128(2)]
    );
}

#[test]
fn the_key_of_a_credit_names_the_version_or_else_the_work() {
    let of_work = PersonCredit {
        role: CreditRole::Composer,
        work: MusicWorkId::new(Uuid::from_u128(9)),
        title: WorkTitle::parse("Work").unwrap(),
        version: None,
    };
    let of_version = PersonCredit {
        role: CreditRole::Translator,
        version: Some(CreditedVersion {
            id: VersionId::new(Uuid::from_u128(1)),
            catalog_number: CatalogNumber::new(1).unwrap(),
            kind: VersionKind::Translation,
            language: None,
        }),
        ..of_work.clone()
    };
    assert_eq!(of_work.key().target, Uuid::from_u128(9));
    assert_eq!(of_version.key().target, Uuid::from_u128(1));
    assert!(of_work.key() < of_version.key());
}
