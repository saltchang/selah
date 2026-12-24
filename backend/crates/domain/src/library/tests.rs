use super::*;

#[test]
fn a_title_is_trimmed() {
    assert_eq!(
        WorkTitle::parse("  奇異恩典 ").map(|title| title.as_str().to_owned()),
        Ok("奇異恩典".to_owned())
    );
}

#[test]
fn a_title_may_hold_200_characters() {
    assert!(WorkTitle::parse(&"恩".repeat(200)).is_ok());
}

#[test]
fn a_title_rejects_201_characters() {
    assert_eq!(WorkTitle::parse(&"恩".repeat(201)), Err(LibraryError::InvalidTitle));
}

#[test]
fn a_title_rejects_only_whitespace() {
    assert_eq!(WorkTitle::parse(" \t "), Err(LibraryError::InvalidTitle));
}

#[test]
fn a_title_rejects_a_control_character() {
    assert_eq!(WorkTitle::parse("Amazing\u{0}Grace"), Err(LibraryError::InvalidTitle));
}

#[test]
fn a_subtitle_holds_1_to_200_characters_on_one_line() {
    assert_eq!(Subtitle::parse(" 副標題 ").unwrap().as_str(), "副標題");
    assert!(Subtitle::parse(&"恩".repeat(200)).is_ok());
    for invalid in ["", " ", "a\nb", &"恩".repeat(201)] {
        assert_eq!(Subtitle::parse(invalid), Err(LibraryError::InvalidSubtitle));
    }
}

#[test]
fn a_year_is_from_1_to_9999() {
    assert_eq!(
        [1, 1779, 9999].map(|year| Year::new(year).map(Year::get)),
        [Ok(1), Ok(1779), Ok(9999)]
    );
    for invalid in [i64::MIN, -1, 0, 10_000, 65_537, i64::MAX] {
        assert_eq!(Year::new(invalid), Err(LibraryError::InvalidYear));
    }
}

#[test]
fn prose_keeps_its_paragraphs_and_tags() {
    let prose = Prose::parse(" <b>One</b>\r\n\r\nTwo\n").unwrap();
    assert_eq!(prose.as_str(), "<b>One</b>\n\nTwo");
}

#[test]
fn prose_holds_1_to_10000_characters_without_control_characters() {
    assert!(Prose::parse(&"恩".repeat(10_000)).is_ok());
    for invalid in ["", "\n", "a\u{0}b", "a\rb", &"恩".repeat(10_001)] {
        assert_eq!(Prose::parse(invalid), Err(LibraryError::InvalidProse));
    }
}

fn work() -> MusicWork {
    MusicWork {
        summary: MusicWorkSummary {
            id: MusicWorkId::new(uuid::Uuid::nil()),
            title: WorkTitle::parse("One").unwrap(),
            version_count: 1,
            revision: Revision(1),
        },
        details: WorkDetails {
            subtitle: Subtitle::parse("Subtitle").ok(),
            year: Year::new(1779).ok(),
            background: Prose::parse("Background").ok(),
            interpretation: None,
        },
    }
}

#[test]
fn an_empty_change_keeps_every_field() {
    let kept = WorkChange::default().apply(work());
    assert_eq!(kept, (work().summary.title, work().details));
}

#[test]
fn a_change_sets_and_clears_only_its_fields() {
    let title = WorkTitle::parse("Two").unwrap();
    let interpretation = Prose::parse("Interpretation").unwrap();
    let change = WorkChange {
        title: Some(title.clone()),
        subtitle: FieldChange::Clear,
        interpretation: FieldChange::Set(interpretation.clone()),
        ..WorkChange::default()
    };
    let details = WorkDetails {
        subtitle: None,
        interpretation: Some(interpretation),
        ..work().details
    };
    assert_eq!(change.apply(work()), (title, details));
}

#[test]
fn each_score_type_parses_from_its_name() {
    for kind in ScoreType::ALL {
        assert_eq!(ScoreType::parse(kind.as_str()), Some(kind));
    }
    assert_eq!(ScoreType::parse("lyrics"), None);
}

#[test]
fn each_score_format_parses_from_its_name() {
    for format in ScoreFormat::ALL {
        assert_eq!(ScoreFormat::parse(format.as_str()), Some(format));
    }
    assert_eq!(ScoreFormat::parse("docx"), None);
}

/// The format of a file short enough that its first and its last bytes are the whole file.
fn detect(file: &[u8]) -> Option<ScoreFormat> {
    ScoreFormat::detect(file, file)
}

#[test]
fn a_pdf_and_a_midi_file_are_known_by_their_signatures() {
    assert_eq!(detect(b"%PDF-1.7\n"), Some(ScoreFormat::Pdf));
    assert_eq!(detect(b"MThd\0\0\0\x06\0\x01\0\x02"), Some(ScoreFormat::Midi));
}

#[test]
fn an_xml_file_with_a_score_as_its_document_type_or_root_is_musicxml() {
    let doctype = "<!DOCTYPE score-partwise PUBLIC \"-//Recordare//DTD MusicXML 4.0 Partwise//EN\" \"partwise.dtd\">";
    for text in [
        format!("<?xml version=\"1.0\"?>\n{doctype}\n<score-partwise>"),
        "\u{feff}<?xml version=\"1.0\"?><!-- made by hand --><score-timewise version=\"4.0\">".to_owned(),
        "<score-partwise>".to_owned(),
    ] {
        assert_eq!(detect(text.as_bytes()), Some(ScoreFormat::MusicXml), "{text}");
        let utf16: Vec<u8> = text.encode_utf16().flat_map(u16::to_le_bytes).collect();
        assert_eq!(detect(&utf16), Some(ScoreFormat::MusicXml), "UTF-16 {text}");
    }
}

/// The parts of a ZIP file that `detect` reads: its first entry, stored with this content, and its list of entries.
fn zip(names: &[&str], content: &str) -> Vec<u8> {
    let length = |name: &str| u16::try_from(name.len()).unwrap().to_le_bytes();
    let first = names[0];
    let entry = [b"PK\x03\x04".as_slice(), &[0; 22], &length(first), &[0; 2]].concat();
    let directory: Vec<u8> = names
        .iter()
        .flat_map(|name| {
            [
                b"PK\x01\x02".as_slice(),
                &[0; 24],
                &length(name),
                &[0; 16],
                name.as_bytes(),
            ]
            .concat()
        })
        .collect();
    let size = u32::try_from(directory.len()).unwrap().to_le_bytes();
    let end = [b"PK\x05\x06".as_slice(), &[0; 8], &size, &[0; 6]].concat();
    [&entry, first.as_bytes(), content.as_bytes(), &directory, &end].concat()
}

const CONTAINER: &str = "META-INF/container.xml";

#[test]
fn a_zip_file_with_the_container_file_and_a_score_is_compressed_musicxml() {
    let real = include_bytes!("score.mxl");
    assert_eq!(detect(real), Some(ScoreFormat::CompressedMusicXml));
    for (names, content) in [
        (
            ["mimetype", CONTAINER, "score.xml"].as_slice(),
            "application/vnd.recordare.musicxml",
        ),
        (&["META-INF/", CONTAINER, "score.xml"], ""),
        (&["奇異恩典.musicxml", CONTAINER], ""),
        (&["scores/score.xml", CONTAINER, "cover.png"], ""),
    ] {
        assert_eq!(
            detect(&zip(names, content)),
            Some(ScoreFormat::CompressedMusicXml),
            "{names:?}"
        );
    }
}

#[test]
fn a_file_with_another_content_has_no_format() {
    for bytes in [
        b"".as_slice(),
        b" %PDF-",
        b"MThd",
        b"PK\x03\x04",
        b"just text",
        b"<!DOCTYPE html><html><score-partwise>",
        b"<?xml version=\"1.0\"?><svg>",
        b"<?xml version=\"1.0\"",
    ] {
        assert_eq!(detect(bytes), None, "{bytes:?}");
    }
}

#[test]
fn a_zip_file_of_another_kind_has_no_format() {
    for (names, content) in [
        (["mimetype", CONTAINER, "page.xml"].as_slice(), "application/epub+zip"),
        (&[CONTAINER, "mimetype", "page.xml"], ""),
        (&["[Content_Types].xml", "word/document.xml"], ""),
        (&["META-INF/", "META-INF/MANIFEST.MF", "Main.class"], ""),
        (&["pom.xml", "notes.txt"], ""),
        (&[CONTAINER, "META-INF/signatures.xml"], ""),
    ] {
        assert_eq!(detect(&zip(names, content)), None, "{names:?}");
    }
}

#[test]
fn a_zip_file_with_a_broken_list_of_entries_has_no_format() {
    let whole = zip(&[CONTAINER, "score.xml"], "");
    // The 6 bytes after the length of the list do not matter.
    for end in 0..whole.len() - 6 {
        assert_eq!(detect(&whole[..end]), None, "the first {end} bytes");
    }
    let directory = whole.windows(4).position(|bytes| bytes == b"PK\x01\x02").unwrap();
    let mut long_name = whole.clone();
    long_name[directory + 28..directory + 30].fill(0xff);
    assert_eq!(detect(&long_name), None);
    let mut long_directory = whole;
    let size = long_directory.len() - 10;
    long_directory[size..size + 4].fill(0xff);
    assert_eq!(detect(&long_directory), None);
}

#[test]
fn a_content_hash_prints_as_lowercase_hex() {
    let mut bytes = [0; 32];
    bytes[0] = 0xab;
    bytes[31] = 0x01;
    let hash = ContentHash(bytes);
    assert_eq!(hash.to_hex(), format!("ab{}01", "00".repeat(30)));
    assert_eq!(format!("{hash:?}"), hash.to_hex());
}
