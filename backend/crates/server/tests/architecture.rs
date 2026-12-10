//! Rule 1 of docs/architecture/architecture.md#bounded-context-在程式中的位置: a context module imports
//! only `shared` and the ports of `search` and `audit`, in every crate.
#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use syn::buffer::{Cursor, TokenBuffer};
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

fn as_context(name: &str) -> Option<&'static str> {
    CONTEXTS.into_iter().find(|context| *context == name)
}

struct Reference {
    context: &'static str,
    segments: Vec<String>,
    from_use: bool,
}

/// The names that a crate root re-exports from a context, such as `pub use planning::Setlist;`.
type Reexports = HashMap<String, &'static str>;

fn use_paths(tree: &syn::UseTree, prefix: &[String], out: &mut Vec<(Vec<String>, String)>) {
    let joined = |name: &syn::Ident| [prefix, &[name.to_string()]].concat();
    match tree {
        syn::UseTree::Path(path) => use_paths(&path.tree, &joined(&path.ident), out),
        syn::UseTree::Name(name) => out.push((joined(&name.ident), name.ident.to_string())),
        syn::UseTree::Rename(rename) => out.push((joined(&rename.ident), rename.rename.to_string())),
        syn::UseTree::Glob(_) => out.push(([prefix, &["*".to_owned()]].concat(), "*".to_owned())),
        syn::UseTree::Group(group) => group.items.iter().for_each(|item| use_paths(item, prefix, out)),
    }
}

/// Every `a::b::c` run in a macro body, which syn leaves as tokens.
fn macro_paths(mut cursor: Cursor, out: &mut Vec<Vec<String>>) {
    let mut run: Vec<String> = Vec::new();
    let mut after_colons = false;
    while !cursor.eof() {
        if let Some((ident, next)) = cursor.ident() {
            if !after_colons && !run.is_empty() {
                out.push(std::mem::take(&mut run));
            }
            run.push(ident.to_string());
            after_colons = false;
            cursor = next;
            continue;
        }
        let colons = cursor
            .punct()
            .filter(|(first, _)| first.as_char() == ':')
            .and_then(|(_, next)| next.punct())
            .filter(|(second, _)| second.as_char() == ':');
        if let Some((_, next)) = colons {
            after_colons = true;
            cursor = next;
            continue;
        }
        out.extend((!run.is_empty()).then(|| std::mem::take(&mut run)));
        after_colons = false;
        if let Some((inner, _, _, next)) = cursor.any_group() {
            macro_paths(inner, out);
            cursor = next;
            continue;
        }
        cursor = cursor.token_tree().unwrap().1;
    }
    out.extend((!run.is_empty()).then_some(run));
}

/// Collects the paths of a file that lie inside a context module: the file's own context, or an inline `mod <context> { … }`.
struct References {
    context: Option<&'static str>,
    depth: usize,
    found: Vec<Reference>,
}

impl References {
    /// Writes a `super::` chain that climbs to the crate root as `crate`, so re-exports resolve the same way.
    fn record(&mut self, mut segments: Vec<String>, from_use: bool) {
        let supers = segments.iter().take_while(|segment| *segment == "super").count();
        if supers > 0 && supers == self.depth {
            segments.splice(..supers, ["crate".to_owned()]);
        }
        if let Some(context) = self.context {
            self.found.push(Reference {
                context,
                segments,
                from_use,
            });
        }
    }
}

impl Visit<'_> for References {
    fn visit_item_mod(&mut self, item: &syn::ItemMod) {
        let outer = self.context;
        self.context = as_context(&item.ident.to_string()).or(outer);
        self.depth += 1;
        visit::visit_item_mod(self, item);
        self.depth -= 1;
        self.context = outer;
    }

    fn visit_item_use(&mut self, item: &syn::ItemUse) {
        let mut paths = Vec::new();
        use_paths(&item.tree, &[], &mut paths);
        for (segments, _) in paths {
            self.record(segments, true);
        }
    }

    fn visit_path(&mut self, path: &syn::Path) {
        self.record(
            path.segments.iter().map(|segment| segment.ident.to_string()).collect(),
            false,
        );
        visit::visit_path(self, path);
    }

    fn visit_macro(&mut self, mac: &syn::Macro) {
        let mut paths = Vec::new();
        macro_paths(TokenBuffer::new2(mac.tokens.clone()).begin(), &mut paths);
        for segments in paths {
            self.record(segments, false);
        }
        visit::visit_macro(self, mac);
    }
}

fn references(file_context: Option<&'static str>, depth: usize, source: &str) -> Vec<Reference> {
    let mut collector = References {
        context: file_context,
        depth,
        found: Vec::new(),
    };
    collector.visit_file(&syn::parse_file(source).unwrap());
    collector.found
}

// shortcut: reads only the crate root's non-glob `pub use`; resolve names fully if a context is ever reached through a glob or a nested re-export.
fn reexports(crate_root: &str) -> Reexports {
    let mut paths = Vec::new();
    syn::parse_file(crate_root)
        .unwrap()
        .items
        .iter()
        .filter_map(|item| match item {
            syn::Item::Use(item) if !matches!(item.vis, syn::Visibility::Inherited) => Some(&item.tree),
            _ => None,
        })
        .for_each(|tree| use_paths(tree, &[], &mut paths));
    paths
        .into_iter()
        .filter(|(_, name)| name != "*")
        .filter_map(|(segments, name)| {
            let first = segments
                .iter()
                .find(|segment| !matches!(segment.as_str(), "crate" | "self"))?;
            Some((name, as_context(first)?))
        })
        .collect()
}

/// The contexts a path reaches: a context named in its module part, or a name a crate root re-exports from one.
/// The last name of a `use` is a module only right after `crate`, `self`, `super` or a selah crate, so `use std::convert::identity;` reaches none.
// shortcut: resolves a re-export through `crate::`, a `super::` chain to the crate root or a selah crate name, not an alias or a `#[path]` module; resolve names fully if a context is reached that way.
fn reached_contexts(
    reference: &Reference,
    own_crate: &str,
    reexports: &HashMap<String, Reexports>,
) -> Vec<&'static str> {
    let segments = &reference.segments;
    let is_root =
        |segment: &String| matches!(segment.as_str(), "crate" | "self" | "super") || reexports.contains_key(segment);
    let last = segments.len().saturating_sub(1);
    let modules = if reference.from_use && segments[..last].iter().all(is_root) {
        segments.len()
    } else {
        last
    };
    let named = segments[..modules].iter().filter_map(|segment| as_context(segment));
    let (krate, name) = match segments.first().map(String::as_str) {
        Some("crate") => (own_crate, segments.get(1)),
        Some(first) if reexports.contains_key(first) => (first, segments.get(1)),
        _ => (own_crate, None),
    };
    let reexported = name.and_then(|name| reexports.get(krate)?.get(name).copied());
    named.chain(reexported).collect()
}

fn violations(references: &[Reference], own_crate: &str, reexports: &HashMap<String, Reexports>) -> Vec<String> {
    let mut found: Vec<String> = references
        .iter()
        .flat_map(|reference| {
            reached_contexts(reference, own_crate, reexports)
                .into_iter()
                .filter(|other| *other != reference.context && !OPEN_TO_EVERY_CONTEXT.contains(other))
                .map(|other| format!("({}) imports {other}", reference.context))
        })
        .collect();
    found.sort();
    found.dedup();
    found
}

/// How many modules deep a file is: 0 for `src/lib.rs`, 1 for `src/library.rs` and `src/library/mod.rs`.
fn module_depth(src: &Path, file: &Path) -> usize {
    let relative = file.strip_prefix(src).unwrap();
    let root_file = relative.ends_with("mod.rs") || relative == Path::new("lib.rs") || relative == Path::new("main.rs");
    relative.components().count() - usize::from(root_file)
}

/// The context of `src/<context>.rs` and of every file under `src/<context>/`.
fn context_of(src: &Path, file: &Path) -> Option<&'static str> {
    let first = file.strip_prefix(src).ok()?.components().next()?;
    as_context(first.as_os_str().to_str()?.trim_end_matches(".rs"))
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
    let crates: Vec<(String, PathBuf)> = fs::read_dir(Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap())
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .map(|dir| (dir.file_name().unwrap().to_str().unwrap().to_owned(), dir.join("src")))
        .collect();
    let reexports: HashMap<String, Reexports> = crates
        .iter()
        .map(|(name, src)| {
            (
                name.clone(),
                reexports(&fs::read_to_string(src.join("lib.rs")).unwrap_or_default()),
            )
        })
        .collect();
    let found: Vec<String> = crates
        .iter()
        .flat_map(|(name, src)| rust_files(src).into_iter().map(move |file| (name, src, file)))
        .flat_map(|(name, src, file)| {
            let references = references(
                context_of(src, &file),
                module_depth(src, &file),
                &fs::read_to_string(&file).unwrap(),
            );
            violations(&references, name, &reexports)
                .into_iter()
                .map(move |violation| format!("{} {violation}", file.display()))
        })
        .collect();
    assert!(found.is_empty(), "{found:#?}");
}

fn selah_crates() -> HashMap<String, Reexports> {
    HashMap::from([("application".to_owned(), Reexports::new())])
}

fn check(context: &'static str, source: &str) -> Vec<String> {
    violations(&references(Some(context), 1, source), "application", &selah_crates())
}

#[test]
fn finds_another_context_in_a_use_declaration() {
    assert_eq!(
        check("library", "use crate::planning::Setlist;"),
        ["(library) imports planning"]
    );
}

#[test]
fn finds_another_context_in_a_nested_use_and_another_crate() {
    let source = "use application::{library::Song, identity::{self}};";
    assert_eq!(check("library", source), ["(library) imports identity"]);
}

#[test]
fn finds_another_context_in_a_path_outside_use() {
    let source = "fn latest() -> super::super::feedback::Comment { todo!() }";
    assert_eq!(check("planning", source), ["(planning) imports feedback"]);
}

#[test]
fn finds_another_context_in_a_macro_body() {
    let source = "fn c() -> usize { vec![crate::planning::Setlist].len() }";
    assert_eq!(check("library", source), ["(library) imports planning"]);
}

#[test]
fn finds_another_context_in_an_inline_module_of_a_file_outside_contexts() {
    let source = "pub mod identity { use crate::planning::Setlist; }\nuse crate::planning::Setlist;";
    assert_eq!(
        violations(&references(None, 0, source), "application", &selah_crates()),
        ["(identity) imports planning"]
    );
}

#[test]
fn finds_another_context_through_a_reexport_of_a_crate_root() {
    let root = "pub mod planning;\npub use planning::{Setlist as List};\npub use self::planning::Song;\nuse planning::Private;";
    let reexports = HashMap::from([("application".to_owned(), reexports(root))]);
    assert_eq!(
        reexports["application"],
        Reexports::from([("List".to_owned(), "planning"), ("Song".to_owned(), "planning")])
    );
    for source in [
        "use crate::List;",
        "fn f(_: crate::Song) {}",
        "fn g(_: application::List) {}",
    ] {
        assert_eq!(
            violations(&references(Some("library"), 1, source), "application", &reexports),
            ["(library) imports planning"],
            "{source}"
        );
    }
    let through_supers = "fn f(_: super::super::Song) {}";
    assert_eq!(
        violations(
            &references(Some("library"), 2, through_supers),
            "application",
            &reexports
        ),
        ["(library) imports planning"]
    );
    let own_item = "fn f(_: super::Song) {}";
    assert_eq!(
        violations(&references(Some("library"), 2, own_item), "application", &reexports),
        Vec::<String>::new()
    );
}

#[test]
fn finds_another_context_through_an_alias_of_a_crate() {
    for source in [
        "use application as app;\nfn f(_: app::planning::Setlist) {}",
        "use crate as root;\nfn f(_: root::planning::Setlist) {}",
    ] {
        assert_eq!(check("library", source), ["(library) imports planning"], "{source}");
    }
}

#[test]
fn allows_shared_search_audit_and_its_own_context() {
    let source =
        "use crate::shared::SongId;\nuse crate::search::Index;\nuse crate::audit::Log;\nuse crate::library::Song;";
    assert_eq!(check("library", source), Vec::<String>::new());
}

#[test]
fn ignores_an_item_that_only_shares_a_context_name() {
    let source = "use std::convert::identity;\nfn f() { let planning = 1; identity(planning); }";
    assert_eq!(check("library", source), Vec::<String>::new());
}

#[test]
fn maps_a_file_to_its_context_by_its_first_folder_or_file_name() {
    let src = Path::new("backend/crates/application/src");
    assert_eq!(context_of(src, &src.join("planning/setlist.rs")), Some("planning"));
    assert_eq!(context_of(src, &src.join("library.rs")), Some("library"));
    assert_eq!(context_of(src, &src.join("readiness.rs")), None);
}

#[test]
fn counts_how_many_modules_deep_a_file_is() {
    let src = Path::new("backend/crates/application/src");
    assert_eq!(module_depth(src, &src.join("lib.rs")), 0);
    assert_eq!(module_depth(src, &src.join("library.rs")), 1);
    assert_eq!(module_depth(src, &src.join("library/mod.rs")), 1);
    assert_eq!(module_depth(src, &src.join("library/song.rs")), 2);
    assert_eq!(module_depth(src, &src.join("library/lib.rs")), 2);
}
