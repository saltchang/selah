use super::*;
use crate::library::{LyricSection, SectionKind, SectionLabel};

fn lyrics(texts: &[&str]) -> Lyrics {
    let section = |text: &&str| LyricSection {
        kind: SectionKind::Verse,
        label: SectionLabel::parse("V1").unwrap(),
        text: Prose::parse(text).unwrap(),
    };
    Lyrics::new(texts.iter().map(section).collect()).unwrap()
}

#[test]
fn a_catalog_number_is_a_positive_integer_of_the_database() {
    assert_eq!(
        [1, 2_147_483_647].map(|number| CatalogNumber::new(number).map(CatalogNumber::get)),
        [Ok(1), Ok(2_147_483_647)]
    );
    for invalid in [i64::MIN, -1, 0, 2_147_483_648, i64::MAX] {
        assert_eq!(CatalogNumber::new(invalid), Err(LibraryError::InvalidCatalogNumber));
    }
}

#[test]
fn each_kind_reads_its_own_name() {
    let names = VersionKind::ALL.map(VersionKind::as_str);
    assert_eq!(names, ["translation", "arrangement", "recording"]);
    assert_eq!(names.map(VersionKind::parse), VersionKind::ALL.map(Some));
    assert_eq!(VersionKind::parse("Translation"), None);
}

#[test]
fn a_language_keeps_the_usual_letter_case() {
    for (raw, tag) in [
        ("nan", "nan"),
        (" ZH-hant ", "zh-Hant"),
        ("en-gb", "en-GB"),
        ("zh-hant-tw", "zh-Hant-TW"),
    ] {
        assert_eq!(Language::parse(raw).unwrap().as_str(), tag);
    }
}

#[test]
fn a_language_rejects_another_form() {
    for invalid in [
        "",
        "-",
        "z",
        "中文",
        "engl",
        "zh-",
        "zh--TW",
        "zh-TW-Hant",
        "zh-Hant-TW-x",
        "zh_TW",
        "e1",
    ] {
        assert_eq!(
            Language::parse(invalid),
            Err(LibraryError::InvalidLanguage),
            "{invalid}"
        );
    }
}

#[test]
fn a_key_is_a_note_with_an_accidental_and_a_mode() {
    for (raw, key) in [(" C ", "C"), ("Eb", "Eb"), ("B♭", "Bb"), ("F♯m", "F#m"), ("Am", "Am")] {
        assert_eq!(MusicalKey::parse(raw).unwrap().as_str(), key);
    }
    for invalid in ["", "H", "c", "m", "b", "C##", "Cmm", "CM", "Cm#", "C D", "降E"] {
        assert_eq!(MusicalKey::parse(invalid), Err(LibraryError::InvalidKey), "{invalid}");
    }
}

#[test]
fn a_time_signature_has_1_to_32_beats_of_a_note_value() {
    for valid in ["4/4", "6/8", "1/1", "32/32", "12/16"] {
        assert_eq!(TimeSignature::parse(valid).unwrap().to_string(), valid);
    }
    for invalid in [
        "", "4", "/", "4/", "0/4", "33/4", "4/3", "4/0", "4/64", "+4/4", "04/4", "4 / 4", "4/4/4",
    ] {
        assert_eq!(
            TimeSignature::parse(invalid),
            Err(LibraryError::InvalidTimeSignature),
            "{invalid}"
        );
    }
}

#[test]
fn a_bpm_is_from_20_to_400() {
    assert_eq!([20, 400].map(|bpm| Bpm::new(bpm).map(Bpm::get)), [Ok(20), Ok(400)]);
    for invalid in [i64::MIN, -72, 0, 19, 401, 65_608, i64::MAX] {
        assert_eq!(Bpm::new(invalid), Err(LibraryError::InvalidBpm));
    }
}

fn details() -> VersionDetails {
    VersionDetails {
        catalog_number: CatalogNumber::new(7).unwrap(),
        kind: VersionKind::Translation,
        language: Some(Language::parse("nan").unwrap()),
        key: Some(MusicalKey::parse("Eb").unwrap()),
        time_signature: Some(TimeSignature::parse("3/4").unwrap()),
        bpm: Some(Bpm::new(72).unwrap()),
        copyright: Some(Prose::parse("Public domain").unwrap()),
        lyrics: lyrics(&["清晨的光"]),
    }
}

#[test]
fn an_empty_change_keeps_every_field() {
    assert_eq!(VersionChange::default().apply(details()), details());
}

#[test]
fn a_change_sets_and_clears_the_fields_it_names() {
    let change = VersionChange {
        catalog_number: Some(CatalogNumber::new(9).unwrap()),
        kind: Some(VersionKind::Recording),
        language: FieldChange::Clear,
        bpm: FieldChange::Set(Bpm::new(90).unwrap()),
        lyrics: Some(lyrics(&["再唱一次", "清晨的光"])),
        ..VersionChange::default()
    };
    let expected = VersionDetails {
        catalog_number: CatalogNumber::new(9).unwrap(),
        kind: VersionKind::Recording,
        language: None,
        bpm: Some(Bpm::new(90).unwrap()),
        lyrics: lyrics(&["再唱一次", "清晨的光"]),
        ..details()
    };
    assert_eq!(change.apply(details()), expected);
}
