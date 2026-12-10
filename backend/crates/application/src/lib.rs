pub mod readiness;

pub mod planning {
    #[derive(Debug)]
    pub struct Setlist;
}

pub mod library {
    #[must_use]
    pub fn describe() -> String {
        format!("{:?}", crate::planning::Setlist)
    }
}
