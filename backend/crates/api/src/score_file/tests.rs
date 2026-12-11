use super::{Unsatisfiable, byte_range};

#[test]
fn reads_one_byte_range_within_the_file() {
    assert_eq!(byte_range("bytes=0-99", 1000), Ok(Some(0..100)));
    assert_eq!(byte_range("bytes=900-", 1000), Ok(Some(900..1000)));
    assert_eq!(byte_range("bytes=-100", 1000), Ok(Some(900..1000)));
    assert_eq!(byte_range("bytes=990-2000", 1000), Ok(Some(990..1000)));
    assert_eq!(byte_range("bytes=-5000", 1000), Ok(Some(0..1000)));
}

#[test]
fn sends_the_whole_file_for_a_value_it_does_not_serve() {
    for value in [
        "bytes=0-1,5-9",
        "items=0-9",
        "bytes=9-0",
        "bytes=-0",
        "bytes=x-9",
        "bytes=0",
    ] {
        assert_eq!(byte_range(value, 1000), Ok(None), "{value}");
    }
}

#[test]
fn refuses_a_range_that_starts_after_the_file() {
    assert_eq!(byte_range("bytes=1000-", 1000), Err(Unsatisfiable));
    assert_eq!(byte_range("bytes=1000-1001", 1000), Err(Unsatisfiable));
}
