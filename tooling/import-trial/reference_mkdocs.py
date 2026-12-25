"""Draws a MkDocs project the way MkDocs would, as the "original" side of the import trial.

It uses Python-Markdown and pymdownx, the libraries MkDocs itself uses, installed by us in a
private environment. The project's own plugins, hooks and themes are never loaded: the settings
file is read as plain data, and only the extensions named in KNOWN are switched on. When a page
needs something only the project's own code can make, that is written down in `needs`, and the
page fails check 15.

    python -I reference_mkdocs.py <project folder> <repository folder> <output.json>
"""

import fnmatch
import json
import posixpath
import re
import sys
import xml.etree.ElementTree as etree
from pathlib import Path
from urllib.parse import unquote, urlsplit

import markdown
import yaml
from markdown.extensions import Extension
from markdown.inlinepatterns import InlineProcessor
from markdown.treeprocessors import Treeprocessor
from pymdownx import emoji, slugs, superfences

PAGE = re.compile(r"\.(md|markdown|mdown|mkdn|mkd)$", re.I)
INDEX = re.compile(r"(^|/)(index|README)\.(md|markdown|mdown|mkdn|mkd)$")

# ---- settings ---------------------------------------------------------------------------


class Settings(yaml.SafeLoader):
    """Reads mkdocs.yml without running anything: a tag that would import Python code is text."""


def _tag(loader, suffix, node):
    if suffix.startswith("ENV"):
        value = loader.construct_sequence(node, deep=True) if isinstance(node, yaml.SequenceNode) else [None]
        return value[-1] if len(value) > 1 else None
    if isinstance(node, yaml.MappingNode):
        return {"python": suffix, **loader.construct_mapping(node, deep=True)}
    return {"python": suffix}


Settings.add_multi_constructor("!", _tag)
Settings.add_multi_constructor("tag:yaml.org,2002:python/", _tag)


def merge(base, extra):
    if not isinstance(base, dict) or not isinstance(extra, dict):
        return extra
    return {**base, **{key: merge(base.get(key), value) for key, value in extra.items()}}


def read_settings(file: Path, repo: Path) -> dict:
    data = yaml.load(file.read_text("utf-8"), Settings) or {}
    parent = data.pop("INHERIT", None)
    if parent:
        base = (file.parent / parent).resolve()
        if base.is_relative_to(repo) and base.exists():
            data = merge(read_settings(base, repo), data)
    return data


def named(entries) -> dict:
    """A plugin or extension list in either of its two spellings, as {name: options}."""
    found = {}
    if isinstance(entries, dict):
        entries = [{key: value} for key, value in entries.items()]
    for entry in entries or []:
        if isinstance(entry, str):
            found[entry] = {}
        elif isinstance(entry, dict):
            for name, options in entry.items():
                found[name] = options if isinstance(options, dict) else {}
    return found


# ---- Markdown ---------------------------------------------------------------------------

SHORT = {
    name: f"markdown.extensions.{name}"
    for name in (
        "abbr admonition attr_list codehilite def_list extra fenced_code footnotes legacy_attrs "
        "legacy_em md_in_html meta nl2br sane_lists smarty tables toc wikilinks"
    ).split()
}
KNOWN = set(SHORT.values()) | {
    f"pymdownx.{name}"
    for name in (
        "arithmatex betterem caret critic details emoji escapeall extra highlight inlinehilite keys "
        "magiclink mark progressbar saneheaders smartsymbols snippets striphtml superfences tabbed "
        "tasklist tilde blocks.admonition blocks.details blocks.tab blocks.definition blocks.html blocks.caption"
    ).split()
}
ICON = r":((?:material|fontawesome|octicons|simple|custom)-[a-z0-9-]+):"


class Icons(Extension):
    """A theme icon is a picture without words. It only needs to not be read as text."""

    def extendMarkdown(self, md):
        class Icon(InlineProcessor):
            def handleMatch(self, m, data):
                element = etree.Element("span")
                element.set("class", "twemoji")
                return element, m.start(0), m.end(0)

        md.inlinePatterns.register(Icon(ICON, md), "trial-icon", 76)


class Links(Extension):
    """MkDocs reads a Markdown link from the page's file. Raw HTML is left to the browser."""

    def __init__(self, source, files):
        super().__init__()
        self.source, self.files = source, files

    def extendMarkdown(self, md):
        source, files = self.source, self.files

        class Walk(Treeprocessor):
            def run(self, root):
                for element in root.iter():
                    key = {"a": "href", "img": "src"}.get(element.tag)
                    url = element.get(key) if key else None
                    if not url:
                        continue
                    parts = urlsplit(url)
                    if parts.scheme or parts.netloc or not parts.path or parts.path.startswith("/"):
                        continue
                    target = posixpath.normpath(
                        posixpath.join(posixpath.dirname(source), unquote(parts.path))
                    )
                    if target in files:
                        element.set(key, f"ref:{target}" + (f"#{parts.fragment}" if parts.fragment else ""))

        md.treeprocessors.register(Walk(md), "trial-links", 0)


def slugifier(option):
    """The few heading-id functions projects name in their settings."""
    name = option.get("python", "") if isinstance(option, dict) else str(option or "")
    if "slugs" in name or "slugify" in name:
        words = option.get("kwds", {}) if isinstance(option, dict) else {}
        if "unicode" in name:
            return markdown.extensions.toc.slugify_unicode
        return slugs.slugify(case=words.get("case", "none"), percent_encode=words.get("percent_encode", False))
    return None


def extensions(settings: dict, project: Path, repo: Path):
    listed = named(settings.get("markdown_extensions"))
    used, options, unknown = [], {}, []
    for name, given in {"toc": {}, "tables": {}, "fenced_code": {}, **listed}.items():
        full = SHORT.get(name, name)
        if full not in KNOWN:
            unknown.append(name)
            continue
        given = {k: v for k, v in given.items() if not (isinstance(v, dict) and "python" in v)}
        if full.endswith(".toc"):
            given = {k: v for k, v in given.items() if k in ("separator",)}
            chosen = slugifier(listed.get(name, {}).get("slugify"))
            if chosen:
                given["slugify"] = chosen
        elif full == "markdown.extensions.codehilite":
            given = {"guess_lang": False, "lang_prefix": "language-", "use_pygments": False}
        elif full == "pymdownx.highlight":
            given = {"pygments_lang_class": True, "auto_title": bool(given.get("auto_title"))}
        elif full == "pymdownx.emoji":
            given = {"emoji_generator": emoji.to_alt}
            used.append(Icons())
        elif full == "pymdownx.arithmatex":
            given = {**given, "generic": True}
        elif full == "pymdownx.superfences":
            fences = [
                {"name": f["name"], "class": f.get("class", f["name"]), "format": superfences.fence_code_format}
                for f in given.get("custom_fences", [])
                if isinstance(f, dict) and "name" in f
            ]
            given = {**given, "custom_fences": fences}
        elif full in ("pymdownx.tabbed", "pymdownx.blocks.tab"):
            given = {"alternate_style": True}
        elif full == "pymdownx.snippets":
            base = given.get("base_path", ["."])
            folders = [(project / one).resolve() for one in ([base] if isinstance(base, str) else base)]
            given = {
                **{k: v for k, v in given.items() if k in ("auto_append", "dedent_subsections")},
                "base_path": [str(one) for one in folders if one.is_relative_to(repo)],
                "restrict_base_path": True,
                "url_download": False,
                "check_paths": False,
            }
        elif full == "pymdownx.magiclink":
            given = {k: v for k, v in given.items() if isinstance(v, (str, bool, int))}
        used.append(full)
        if given:
            options[full] = given
    if "pymdownx.superfences" in used and "pymdownx.highlight" not in used:
        used.append("pymdownx.highlight")
        options["pymdownx.highlight"] = {"pygments_lang_class": True}
    if "pymdownx.superfences" in used and "markdown.extensions.fenced_code" in used:
        used.remove("markdown.extensions.fenced_code")
    return used, options, unknown


def front_matter(text: str):
    """MkDocs accepts YAML between dashes, or bare "Key: value" lines at the very top."""
    text = text.removeprefix("\ufeff")
    block = re.match(r"^-{3}[ \t]*\n(.*?\n)(?:\.{3}|-{3})[ \t]*(?:\n|$)", text, re.S)
    if block:
        try:
            data = yaml.load(block.group(1), Settings)
        except yaml.YAMLError:
            data = None
        if isinstance(data, dict):
            return data, text[block.end() :].lstrip("\n")
        return {}, text
    data, lines = {}, text.split("\n")
    key = None
    while lines:
        line = lines[0]
        pair = re.match(r"^[ ]{0,3}([A-Za-z0-9_-]+):\s*(.*)", line)
        more = re.match(r"^[ ]{4,}(.+)", line)
        if pair:
            key = pair.group(1).lower().strip()
            data[key] = pair.group(2).strip()
        elif more and key:
            data[key] += " " + more.group(1).strip()
        else:
            break
        lines.pop(0)
    return data, "\n".join(lines).lstrip("\n") if data else text


FENCE = re.compile(r"^[ \t>]*(`{3,}|~{3,})")


def outside_code(text: str):
    """Every line that is not inside a fenced block, without its code spans."""
    fence = None
    for line in text.split("\n"):
        mark = FENCE.match(line)
        if fence:
            if mark and mark.group(1).startswith(fence):
                fence = None
        elif mark:
            fence = mark.group(1)
        else:
            yield re.sub(r"(`+).*?\1", "", line)


def file_includes(text: str, source: Path, project: Path, repo: Path, names: set, needs: set) -> str:
    """Two common ways to paste a file into a page. Both only copy text, so they are done here."""

    def read(name: str, folders) -> str | None:
        for folder in folders:
            file = (folder / name).resolve()
            if file.is_relative_to(repo) and file.is_file():
                return file.read_text("utf-8")
        needs.add(f"a missing include: {name}")
        return None

    # {* path ln[1:3] hl[2] *}: a source file shown as a code block (FastAPI, Typer, SQLModel).
    if "markdown_include_variants" in names:

        def code(match):
            name, rest = match.group(1), match.group(2)
            found = read(name, [project])
            if found is None:
                return match.group(0)
            lines = found.rstrip("\n").split("\n")
            wanted = re.search(r"ln\[([\d:,]+)\]", rest)
            if wanted:
                picked = []
                for part in wanted.group(1).split(","):
                    first, _, last = part.partition(":")
                    picked += lines[int(first) - 1 : int(last or first)]
                lines = picked
            language = {"py": "Python", "html": "html"}.get(name.rsplit(".", 1)[-1], name.rsplit(".", 1)[-1])
            return "\n".join([f"```{language}", *lines, "```"])

        text = re.sub(r"^\{\*\s*(\S+)(.*?)\*\}[ \t]*$", code, text, flags=re.M)

    # {!path!}: a file pasted as it is.
    if names & {"mdx_include", "markdown_include.include"}:
        for _ in range(5):
            pasted = re.sub(
                r"\{!\s*(\S+?)\s*!\}",
                lambda m: (lambda found: m.group(0) if found is None else found.rstrip("\n"))(
                    read(m.group(1), [project, source.parent])
                ),
                text,
            )
            if pasted == text:
                break
            text = pasted
    return text


def needs_code(text: str, names: set, plugins: set, needs: set) -> None:
    """Syntax whose output only the project's plugins can produce."""
    lines = list(outside_code(text))
    body = "\n".join(lines)
    if re.search(r"^\s*:::\s*\S", body, re.M) and plugins | names & {"mkdocstrings", "mkautodoc", "mkdocs-click"}:
        needs.add("a reference generated from source code (:::)")
    if {"macros", "zensical.extensions.macros"} & (plugins | names) and re.search(r"\{\{|\{%", body):
        needs.add("a macro ({{ … }} or {% … %})")
    if "include-markdown" in plugins and re.search(r"\{%-?\s*include", body):
        needs.add("the include-markdown plugin")
    if "markdown-exec" in plugins and re.search(r"^[ \t>]*(`{3,}|~{3,}).*\bexec=", text, re.M):
        needs.add("the output of a program (markdown-exec)")
    if re.search(r"^<!--\s*(tags|material/tags)", body, re.M):
        needs.add("a list of tags made by a plugin")


# ---- pages and navigation ---------------------------------------------------------------


def old_address(source: str, directories: bool) -> str:
    stem = PAGE.sub("", source)
    if INDEX.search(source):
        folder = posixpath.dirname(source)
        return f"/{folder}/" if folder else "/"
    return f"/{stem}/" if directories else f"/{stem}.html"


def ignored(source: str, patterns: list[str]) -> bool:
    """The part of the .gitignore rules that projects use in `exclude_docs`."""
    result = False
    for line in patterns:
        rule = line.strip()
        if not rule or rule.startswith("#"):
            continue
        keep = rule.startswith("!")
        rule = rule.lstrip("!")
        anchored = "/" in rule.rstrip("/")
        folder = rule.endswith("/")
        rule = rule.strip("/")
        parts = source.split("/")
        tails = [source] if anchored else ["/".join(parts[i:]) for i in range(len(parts))]
        hit = any(
            fnmatch.fnmatch(tail, f"{rule}/*") or (not folder and fnmatch.fnmatch(tail, rule)) for tail in tails
        )
        if not anchored and not hit:
            hit = any(fnmatch.fnmatch(part, rule) for part in (parts[:-1] if folder else parts))
        if hit:
            result = not keep
    return result


def main() -> None:
    project, repo, out = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), Path(sys.argv[3])
    settings = read_settings(next(project / n for n in ("mkdocs.yml", "mkdocs.yaml") if (project / n).exists()), repo)
    docs = (project / (settings.get("docs_dir") or "docs")).resolve()
    plugins = named(settings.get("plugins"))
    used, options, unknown = extensions(settings, project, repo)
    names = set(named(settings.get("markdown_extensions")))
    directories = settings.get("use_directory_urls") is not False

    patterns = [".*", "/templates/", *str(settings.get("exclude_docs") or "").split("\n")]
    patterns += str(settings.get("draft_docs") or "").split("\n")
    excluded = plugins.get("exclude", {}).get("glob") or []
    excluded = [excluded] if isinstance(excluded, str) else excluded
    files = {
        path.relative_to(docs).as_posix()
        for path in docs.rglob("*")
        if path.is_file() and path.resolve().is_relative_to(repo)
    }
    files = {
        f for f in files if not ignored(f, patterns) and not any(fnmatch.fnmatch(f, glob) for glob in excluded)
    }
    for f in [f for f in files if posixpath.basename(f) == "README.md"]:
        if posixpath.join(posixpath.dirname(f), "index.md") in files:
            files.discard(f)
    if "blog" in plugins or "material/blog" in plugins:
        blog = (plugins.get("blog") or plugins.get("material/blog") or {}).get("blog_dir", "blog").strip("/")
        files = {f for f in files if not (PAGE.search(f) and f.startswith(f"{blog}/"))}
    sources = sorted(f for f in files if PAGE.search(f))

    pages = {}
    for source in sources:
        needs: set[str] = set()
        meta, text = front_matter((docs / source).read_text("utf-8", "replace"))
        text = file_includes(text, docs / source, project, repo, names, needs)
        needs_code(text, names, set(plugins), needs)
        if any(name in ("callouts",) for name in unknown) or "gh-admonitions" in plugins:
            text = github_callouts(text)
        if meta.get("template") and str(meta["template"]).strip():
            needs.add(f"the project's own page template ({meta['template']})")
        md = markdown.Markdown(extensions=[*used, Links(source, files)], extension_configs=options)
        try:
            html = md.convert(text)
        except Exception as error:  # noqa: BLE001 - one odd page must not stop the trial
            html = ""
            needs.add(f"a page the reference could not draw ({type(error).__name__})")
        first = re.match(r"\s*#[ \t]+(.+?)[ \t]*#*[ \t]*(?:\{[^}]*\})?[ \t]*(?:\n|$)", text)
        pages[source] = {
            "source": source,
            "address": old_address(source, directories),
            "html": html,
            "metaTitle": str(meta["title"]) if meta.get("title") else None,
            "firstHeading": plain(first.group(1)) if first else None,
            "metaDescription": str(meta.get("description") or "") or None,
            "needs": sorted(needs),
        }

    def fallback(source: str) -> str:
        name = posixpath.basename(PAGE.sub("", source))
        if name.lower() in ("index", "readme"):
            name = posixpath.basename(posixpath.dirname(source)) or "Home"
        name = name.replace("-", " ").replace("_", " ")
        return name.capitalize() if name.lower() == name else name

    nav, titles = [], {}

    def add(source: str, label, trail) -> None:
        source = posixpath.normpath(source.lstrip("/"))
        if source not in pages:
            return
        page = pages[source]
        if label:
            titles.setdefault(source, label)
        nav.append(
            {
                "source": source,
                "label": label or page["metaTitle"] or page["firstHeading"] or fallback(source),
                "trail": trail,
                "group": "",
            }
        )

    literate = plugins.get("literate-nav")

    def walk(items, trail) -> None:
        for item in items or []:
            if isinstance(item, str):
                if literate is not None and item.endswith("/"):
                    walk(folder_nav(item), trail)
                elif literate is not None and "*" in item:
                    listed = {entry["source"] for entry in nav}
                    for source in sources:
                        if fnmatch.fnmatch(source, item) and source not in listed:
                            add(source, None, trail)
                else:
                    add(item, None, trail)
            elif isinstance(item, dict):
                for label, value in item.items():
                    if isinstance(value, list):
                        walk(value, [*trail, str(label)])
                    elif isinstance(value, str) and not re.match(r"^[a-z]+:|^//", value, re.I):
                        if literate is not None and value.endswith("/"):
                            walk(folder_nav(value), [*trail, str(label)])
                        else:
                            add(value, str(label), trail)

    def folder_nav(folder: str) -> list:
        """literate-nav: a folder's own list of pages, written as Markdown links."""
        file = docs / folder / literate.get("nav_file", "SUMMARY.md")
        items = []
        if literate.get("implicit_index") and posixpath.join(folder, "index.md") in pages:
            items.append(posixpath.join(folder, "index.md"))
        if file.exists():
            for label, target in re.findall(r"^\s*[*+-]\s*\[([^\]]+)\]\(([^)]+)\)", file.read_text("utf-8"), re.M):
                items.append({label: posixpath.normpath(posixpath.join(folder, target))})
            if len(items) > 1 or not literate.get("implicit_index"):
                return items
        rest = [s for s in sources if posixpath.dirname(s) == folder.rstrip("/") and not INDEX.search(s)]
        return [*items, *rest] if items else [s for s in sources if posixpath.dirname(s) == folder.rstrip("/")]

    if isinstance(settings.get("nav"), list):
        walk(settings["nav"], [])
    else:

        def tree(folder: str, trail) -> None:
            here = [s for s in sources if posixpath.dirname(s) == folder]
            here.sort(key=lambda s: (not INDEX.search(s), s))
            for source in here:
                add(source, None, trail)
            prefix = f"{folder}/" if folder else ""
            for name in sorted({s[len(prefix) :].split("/")[0] for s in sources if s.startswith(prefix)}):
                if any(s.startswith(f"{prefix}{name}/") for s in sources):
                    title = name.replace("-", " ").replace("_", " ")
                    tree(prefix + name, [*trail, title.capitalize() if title.lower() == title else title])

        tree("", [])

    redirects = []
    for old, new in (plugins.get("redirects", {}).get("redirect_maps") or {}).items():
        target, _, fragment = str(new).partition("#")
        if target in pages:
            redirects.append([old_address(str(old), directories), target])

    # The headline a reader sees: the page's own first-level heading, or else the title the
    # theme prints for it.
    for source, page in pages.items():
        page["fallbackTitle"] = (
            titles.get(source) or page.pop("metaTitle") or page["firstHeading"] or fallback(source)
        )
        page.pop("metaTitle", None)
        page.pop("firstHeading", None)

    site = urlsplit(str(settings.get("site_url") or ""))
    json_out = {
        "tool": "mkdocs",
        "base": site.path.rstrip("/"),
        "files": str(docs),
        "pages": list(pages.values()),
        "nav": nav,
        "redirects": redirects,
        "notes": {"extensions not known to the reference": unknown, "plugins": sorted(plugins)},
    }
    out.write_text(json.dumps(json_out), "utf-8")


def plain(text: str) -> str:
    text = re.sub(ICON, "", re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text))
    return re.sub(r"[`*]|(?<!\w)_|_(?!\w)|<[^>]+>", "", text).strip()


def github_callouts(text: str) -> str:
    """`> [!NOTE]` drawn as an admonition, which two small plugins do."""
    lines, out, at, fence = text.split("\n"), [], 0, None
    while at < len(lines):
        line = lines[at]
        mark = FENCE.match(line)
        if fence or mark:
            if fence and mark and mark.group(1).startswith(fence):
                fence = None
            elif not fence and mark and not line.lstrip().startswith(">"):
                fence = mark.group(1)
            out.append(line)
            at += 1
            continue
        start = re.match(r"^([ \t]*)>\s*\[!(\w+)\]\s*(.*)$", line)
        if not start:
            out.append(line)
            at += 1
            continue
        indent, kind, title = start.groups()
        out.append(f'{indent}!!! {kind.lower()} "{title.strip() or kind.capitalize()}"')
        at += 1
        while at < len(lines) and re.match(r"^[ \t]*>", lines[at]):
            out.append(indent + "    " + re.sub(r"^[ \t]*> ?", "", lines[at]))
            at += 1
        out.append("")
    return "\n".join(out)


main()
