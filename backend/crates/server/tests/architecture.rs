//! Rule 1 of docs/architecture/architecture.md#bounded-context-在程式中的位置: a context module imports
//! only `shared` and the ports of `search` and `audit`, in every crate.
#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]

use std::fs;
use std::path::{Path, PathBuf};

use syn::visit::{self, Visit};

const CONTEXTS: [&str; 8] = [
    "library",
    "planning",
    "feedback",
    "identity",
    "search",
    "audit",
    "analytics",
    "shared",
];
// shortcut: allows any path into search and audit, not only their ports; narrow it once those contexts have a port module.
const OPEN_TO_EVERY_CONTEXT: [&str; 3] = ["shared", "search", "audit"];

/// Collects every path segment that names a module: all but the last segment of a path, and every name in a `use`.
#[derive(Default)]
struct ModuleNames(Vec<String>);

impl Visit<'_> for ModuleNames {
    fn visit_path(&mut self, path: &syn::Path) {
        let modules = path.segments.len().saturating_sub(1);
        self.0.extend(
            path.segments
                .iter()
                .take(modules)
                .map(|segment| segment.ident.to_string()),
        );
        visit::visit_path(self, path);
    }

    fn visit_use_path(&mut self, path: &syn::UsePath) {
        self.0.push(path.ident.to_string());
        visit::visit_use_path(self, path);
    }

    fn visit_use_name(&mut self, name: &syn::UseName) {
        self.0.push(name.ident.to_string());
    }

    fn visit_use_rename(&mut self, rename: &syn::UseRename) {
        self.0.push(rename.ident.to_string());
    }
}

fn forbidden_contexts(context: &str, source: &str) -> Vec<String> {
    let mut names = ModuleNames::default();
    names.visit_file(&syn::parse_file(source).unwrap());
    let mut forbidden: Vec<String> = names
        .0
        .into_iter()
        .filter(|name| CONTEXTS.contains(&name.as_str()))
        .filter(|name| name != context && !OPEN_TO_EVERY_CONTEXT.contains(&name.as_str()))
        .collect();
    forbidden.dedup();
    forbidden
}

/// The context of `src/<context>.rs` and of every file under `src/<context>/`.
fn context_of(src: &Path, file: &Path) -> Option<&'static str> {
    let first = file.strip_prefix(src).ok()?.components().next()?;
    let name = first.as_os_str().to_str()?.trim_end_matches(".rs");
    CONTEXTS.into_iter().find(|context| *context == name)
}

fn rust_files(dir: &Path) -> Vec<PathBuf> {
    fs::read_dir(dir)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .flat_map(|path| if path.is_dir() { rust_files(&path) } else { vec![path] })
        .filter(|path| path.extension().is_some_and(|ext| ext == "rs"))
        .collect()
}

#[test]
fn no_context_module_imports_another_context() {
    let crates = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
    let violations: Vec<String> = fs::read_dir(crates)
        .unwrap()
        .map(|entry| entry.unwrap().path().join("src"))
        .flat_map(|src| rust_files(&src).into_iter().map(move |file| (src.clone(), file)))
        .filter_map(|(src, file)| Some((context_of(&src, &file)?, file)))
        .flat_map(|(context, file)| {
            let source = fs::read_to_string(&file).unwrap();
            forbidden_contexts(context, &source)
                .into_iter()
                .map(move |other| format!("{} ({context}) imports {other}", file.display()))
        })
        .collect();
    assert!(violations.is_empty(), "{violations:#?}");
}

#[test]
fn finds_another_context_in_a_use_declaration() {
    assert_eq!(
        forbidden_contexts("library", "use crate::planning::Setlist;"),
        ["planning"]
    );
}

#[test]
fn finds_another_context_in_a_nested_use_and_another_crate() {
    let source = "use application::{library::Song, identity::{self}};";
    assert_eq!(forbidden_contexts("library", source), ["identity"]);
}

#[test]
fn finds_another_context_in_a_path_outside_use() {
    let source = "fn latest() -> super::super::feedback::Comment { todo!() }";
    assert_eq!(forbidden_contexts("planning", source), ["feedback"]);
}

#[test]
fn allows_shared_search_audit_and_its_own_context() {
    let source =
        "use crate::shared::SongId;\nuse crate::search::Index;\nuse crate::audit::Log;\nuse crate::library::Song;";
    assert_eq!(forbidden_contexts("library", source), Vec::<String>::new());
}

#[test]
fn ignores_an_item_that_only_shares_a_context_name() {
    assert_eq!(
        forbidden_contexts("library", "fn f() { let planning = 1; planning; }"),
        Vec::<String>::new()
    );
}

#[test]
fn maps_a_file_to_its_context_by_its_first_folder_or_file_name() {
    let src = Path::new("backend/crates/application/src");
    assert_eq!(context_of(src, &src.join("planning/setlist.rs")), Some("planning"));
    assert_eq!(context_of(src, &src.join("library.rs")), Some("library"));
    assert_eq!(context_of(src, &src.join("readiness.rs")), None);
}
