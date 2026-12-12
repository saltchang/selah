// Windows release builds open no console window next to the App.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    selah_app::run();
}
fn  badly_formatted ( ) { }
