"""Checks every link in docs/: relative files, heading anchors, and spike tag links.
Other external links are not checked.

Usage: python3 -I check-links.py <repo-root>
Exit code 1 when a link is broken.
"""
import re
import subprocess
import sys
from pathlib import Path

root = Path(sys.argv[1]).resolve()
tag_link = re.compile(r"https://github\.com/saltchang/selah/tree/(spike-[a-z0-9-]+)/([^)#\s]+)")


def slug(heading):
    s = re.sub(r"[^\w\- ]", "", heading.strip().lower())
    return s.replace(" ", "-")


def anchors(path):
    text = re.sub(r"^```.*?^```", "", path.read_text(), flags=re.M | re.S)
    seen, result = {}, set()
    for h in re.findall(r"^#+ (.*)$", text, re.M):
        s = slug(h)
        result.add(f"{s}-{seen[s]}" if s in seen else s)  # GitHub suffixes repeated headings with -1, -2
        seen[s] = seen.get(s, 0) + 1
    return result


broken = 0
checked = 0
for doc in sorted(root.glob("docs/**/*.md")):
    for url in re.findall(r"\]\(([^)\s]+)\)", doc.read_text()):
        checked += 1
        m = tag_link.match(url)
        if m:
            tag, path = m.groups()
            ok = subprocess.run(["git", "-C", str(root), "cat-file", "-e", f"{tag}:{path}"],
                                capture_output=True).returncode == 0
            if not ok:
                print(f"BROKEN {doc.relative_to(root)}: {url} (tag or path missing; run git fetch --tags)")
                broken += 1
            continue
        if url.startswith(("http://", "https://", "mailto:")):
            continue
        path, _, anchor = url.partition("#")
        target = (doc.parent / path).resolve() if path else doc
        if not target.exists():
            print(f"BROKEN {doc.relative_to(root)}: {url} (file missing)")
            broken += 1
        elif anchor and target.suffix == ".md" and anchor not in anchors(target):
            print(f"BROKEN {doc.relative_to(root)}: {url} (anchor missing)")
            broken += 1
print(f"checked {checked} links, {broken} broken")
sys.exit(1 if broken else 0)
