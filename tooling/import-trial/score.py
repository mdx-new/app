"""Compares every page of an imported site with the original, and says which pages pass.

Both sides are HTML: the original from a reference renderer, the import from `docs build`.
Each is read into the same plain list of facts (words, headings, code, links and so on), and the
facts are compared with the rules in README.md. A page passes only when every rule holds.

    python -I score.py <reference.json> <import folder> <result.json>
"""

import hashlib
import json
import posixpath
import re
import sys
import unicodedata
from bisect import bisect_left
from collections import Counter
from pathlib import Path
from urllib.parse import unquote, urlsplit

import lxml.html
from lxml import etree

BLOCKS = set(
    "p div li ul ol table thead tbody tr td th h1 h2 h3 h4 h5 h6 pre blockquote figure figcaption section "
    "details summary dl dt dd br hr nav aside header footer article center".split()
)
SKIP = set("script style template svg noscript button input select textarea title head object form".split())
TYPOGRAPHY = str.maketrans(
    {"‘": "'", "’": "'", "‚": "'", "“": '"', "”": '"', "„": '"', "–": "-", "—": "-", "‑": "-", "\u00ad": None,
     "\u200b": None, "\ufe0f": None, "«": '"', "»": '"'}
)


def tokens(text: str) -> list[str]:
    """Words, numbers and symbols, without the spacing and typographic forms between them."""
    text = unicodedata.normalize("NFKC", text.translate(TYPOGRAPHY)).translate(TYPOGRAPHY)
    return re.findall(r"⟦\w+⟧|\w+|-+|[^\w\s-]", re.sub(r"-{2,3}(?!-)", "-", text))


def norm(text: str) -> str:
    return " ".join(tokens(text))


def code_text(text: str) -> str:
    lines = [line.rstrip() for line in text.replace("\r", "").split("\n")]
    while lines and not lines[0]:
        lines.pop(0)
    while lines and not lines[-1]:
        lines.pop()
    return "\n".join(lines)


class Facts:
    """What a reader finds on one page."""

    def __init__(self, resolve, imported: bool, embeds=frozenset()):
        self.resolve, self.imported, self.embeds = resolve, imported, embeds
        self.buffer: list[str] = []
        self.headings, self.code, self.tables, self.images = [], [], [], []
        self.links, self.callouts, self.tabs, self.math = [], [], [], []
        #: Differences that are allowed, by the name README.md gives them.
        self.allowed: set[str] = set()
        self.fields, self.tips, self.footnotes, self.embedded, self.unknown = [], [], [], [], []
        self.ids: dict[str, str | None] = {}
        self.title: str | None = None
        self.lede: str | None = None

    # ---- reading ----------------------------------------------------------------------

    def children(self, node) -> None:
        if node.text:
            self.buffer.append(node.text)
        for child in node:
            self.visit(child)
            if child.tail:
                self.buffer.append(child.tail)

    def capture(self, node) -> str:
        """The words inside a node. They stay in the page's own text as well."""
        start = len(self.buffer)
        self.children(node)
        return "".join(self.buffer[start:])

    def aside(self, node) -> str:
        """The words inside a node, taken out of the page's own text."""
        kept, self.buffer = self.buffer, []
        self.children(node)
        found, self.buffer = "".join(self.buffer), kept
        return found

    def mark(self, name: str) -> None:
        self.buffer.append(f" ⟦{name}⟧ ")

    def visit(self, node) -> None:
        if not isinstance(node.tag, str):
            return
        tag, classes = node.tag, set((node.get("class") or "").split())
        name = node.get("id") or (node.get("name") if tag == "a" else None)
        if name:
            self.ids.setdefault(name, None)
        if tag in SKIP or "sr-only" in classes:
            return
        block = tag in BLOCKS
        if block:
            self.buffer.append(" ")
        if not self.special(node, tag, classes):
            self.children(node)
        if block:
            self.buffer.append(" ")

    def special(self, node, tag, classes) -> bool:
        """Parts that are more than words. True when the part has been read completely."""
        get = node.get
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            for anchor in node.xpath('.//a[contains(@class,"anchor") or contains(@class,"headerlink")]'):
                anchor.drop_tree()
            text = norm(self.capture(node))
            level = int(tag[1])
            self.headings.append([level, text])
            for one in [node, *node.xpath(".//*[@id]")]:
                if one.get("id"):
                    self.ids[one.get("id")] = text
            return True
        if tag == "pre" or "ds-code" in classes or "docs-mermaid" in classes or "highlight" in classes:
            return self.read_code(node, tag, classes)
        if tag == "table":
            rows = [
                [norm(self.cell_text(cell)) for cell in row.xpath("./td|./th")]
                for row in node.iter("tr")
            ]
            self.tables.append([row for row in rows if any(row)])
            return False
        if tag in ("img", "iframe", "video", "audio"):
            self.read_media(node, tag, classes)
            return True
        if tag == "a" and get("href") is not None:
            return self.read_link(node, classes)
        if "arithmatex" in classes or tag == "math" or "docs-math" in classes:
            if self.imported and "docs-math" in classes and not node.xpath('.//*[local-name()="math"]'):
                # temml fell back to <code> instead of rendering a formula.
                return False
            self.math.append(self.math_source(node))
            self.mark("math")
            return True
        if self.imported:
            return self.special_import(node, tag, classes)
        return self.special_original(node, tag, classes)

    def math_source(self, node) -> str:
        annotation = node.xpath('.//*[local-name()="annotation" and @encoding="application/x-tex"]')
        if annotation:
            source = "".join(annotation[0].itertext())
        elif node.get("data-tex") is not None:
            source = node.get("data-tex")
        else:
            source = "".join(node.itertext())
        return re.sub(r"\s+", "", re.sub(r"^\s*(\\\(|\\\[|\$+)|(\\\)|\\\]|\$+)\s*$", "", source))

    def cell_text(self, node) -> str:
        if not isinstance(node.tag, str):
            return ""
        parts = [node.text or ""]
        for child in node:
            tag = child.tag if isinstance(child.tag, str) else ""
            classes = set((child.get("class") or "").split())
            is_math = (
                "arithmatex" in classes
                or tag == "math"
                or ("docs-math" in classes and (not self.imported or bool(child.xpath('.//*[local-name()="math"]'))))
            )
            parts.append(self.math_source(child) if is_math else self.cell_text(child))
            parts.append(child.tail or "")
        return "".join(parts)

    def read_code(self, node, tag, classes) -> bool:
        pre = node if tag == "pre" else next(node.iter("pre"), None)
        if pre is None:
            return False
        if self.imported and "docs-mermaid" in classes:
            self.code.append([code_text("".join(pre.itertext())), "", True])
        elif self.imported and "ds-code" in classes:
            lines = pre.xpath('.//span[contains(concat(" ",@class," ")," ln ")]')
            text = "\n".join("".join(line.itertext()) for line in lines) if lines else "".join(pre.itertext())
            title = "".join(node.xpath('string(.//*[contains(@class,"ds-code-title")])'))
            language = "".join(node.xpath('string(.//*[contains(@class,"docs-code-lang")])'))
            self.code.append([code_text(text), title, bool(language) or title != "Text"])
        else:
            title = "".join(node.xpath('string(.//*[contains(@class,"filename")])')) if pre is not node else ""
            names = " ".join([get_class(node), *(get_class(one) for one in pre.iter("code")), get_class(pre)])
            language = re.search(r"\blanguage-(\S+)", names)
            plain = not language or language.group(1).lower() in ("text", "none", "plain", "plaintext", "txt")
            fenced = re.search(r"\b(mermaid|math)\b", names)
            text = re.sub(r"\((\d+)\)!", r"(\1)", "".join(pre.itertext()))
            self.code.append([code_text(text), title.strip(), not plain or bool(fenced)])
        self.mark("code")
        return True

    def read_media(self, node, tag, classes) -> None:
        source = node.get("src") or next((s.get("src") for s in node.iter("source") if s.get("src")), "") or ""
        mode = node.get("data-mode") or ""
        fragment = urlsplit(source).fragment if "#only-" in source else ""
        if fragment in ("only-dark", "only-light", "gh-dark-mode-only", "gh-light-mode-only"):
            mode = "dark" if "dark" in fragment else "light"
            source = source.split("#")[0]
        for parent in [node, *node.iterancestors("picture")]:
            looks = get_class(parent)
            mode = "dark" if "docs-only-dark" in looks else "light" if "docs-only-light" in looks else mode
        kind = {"img": "image"}.get(tag, tag)
        target = self.resolve(source, media=True)
        if self.imported and tuple(target[:2]) in self.embeds:
            self.embedded.append(target[:2])
            self.mark("embed")
            return
        self.images.append([kind, target, norm(node.get("alt") or "") if tag == "img" else "", mode])
        self.mark("media")

    def read_link(self, node, classes) -> bool:
        target = self.resolve(node.get("href"))
        if node.get("data-embed") is not None or (self.imported and tuple(target[:2]) in self.embeds):
            self.aside(node)
            self.embedded.append(target[:2])
            self.mark("embed")
            return True
        if "footnote-backref" in classes:
            return True
        before = len(self.images)
        text = norm(self.capture(node))
        if text or len(self.images) > before:
            self.links.append([text, target])
        return True

    def special_original(self, node, tag, classes) -> bool:
        if "twemoji" in classes:
            return True
        if tag == "sup" and (node.get("id") or "").startswith("fnref"):
            self.mark("note")
            return True
        if "footnote" in classes:
            for item in node.iter("li"):
                self.footnotes.append(norm(self.aside(item)))
            return True
        if node.get("data-tip") is not None:
            self.tips.append(norm(node.get("data-tip")))
            return False
        if node.get("data-field"):
            self.fields.append(json.loads(node.get("data-field")))
            return False
        if "admonition" in classes and tag == "div":
            title = node.find("p")
            has = title is not None and "admonition-title" in get_class(title)
            self.callouts.append(["callout", norm(self.aside(title)) if has else ""])
            if has:
                drop(title)
            return False
        if node.get("data-f") == "callout":
            self.callouts.append(["callout", norm(node.get("data-title"))])
            return False
        if tag == "details":
            return self.read_fold(node)
        if "tabbed-set" in classes:
            labels = [norm(self.aside(one)) for one in node.xpath('./div[contains(@class,"tabbed-labels")]/label')]
            self.tabs.append(labels)
            for one in node.xpath('./div[contains(@class,"tabbed-content")]'):
                self.children(one)
            return True
        if node.get("data-f") == "tabs":
            self.tabs.append([norm(one.get("data-title") or "") for one in node.xpath('./*[@data-f="tab"]')])
        return False

    def special_import(self, node, tag, classes) -> bool:
        if "docs-placeholder" in classes:
            self.unknown.append(norm("".join(node.itertext())))
            return True
        if node.get("role") == "tooltip":
            self.tips.append(norm(self.aside(node)))
            return True
        if "dx-note-mark" in classes:
            self.mark("note")
            return True
        if tag == "sup" and node.xpath('./a[starts-with(@href,"#fn-")]'):
            self.mark("note")
            return True
        if "dx-note" in classes:
            for number in node.xpath('.//*[contains(@class,"dx-note-num")]'):
                number.drop_tree()
            self.footnotes.append(norm(self.aside(node)))
            return True
        if "docs-footnotes" in classes:
            for item in node.iter("li"):
                for back in item.xpath('.//a[starts-with(@href,"#fnref-")]'):
                    back.drop_tree()
                self.footnotes.append(norm(self.aside(item)))
            return True
        if "ds-callout" in classes:
            title = next(iter(node.xpath('.//p[contains(@class,"docs-callout-title")]')), None)
            label = norm("".join(title.itertext())) if title is not None else ""
            own = ""
            if title is not None:
                # A title written as a bold first line is a title too.
                after = title.getnext()
                if after is not None and after.tag == "p" and len(after) == 1 and after[0].tag == "strong":
                    if not (after.text or "").strip() and not (after[0].tail or "").strip():
                        own = norm("".join(after.itertext()))
                drop(title)
            self.callouts.append(["callout", label, own])
            return False
        if tag == "details" and "dx-try" not in classes:
            return self.read_fold(node)
        if "docs-tabs" in classes:
            self.tabs.append([norm("".join(one.itertext())) for one in node.xpath('./div[@role="tablist"]/button')])
            for one in node.xpath('./div[@role="tabpanel"]'):
                for title in one.xpath('./p[contains(@class,"docs-tab-title")]'):
                    drop(title)
                self.children(one)
            return True
        if "docs-field" in classes:
            head = node.find("p")
            of = lambda name: "".join(head.xpath(f'string(.//*[contains(@class,"{name}")])'))  # noqa: E731
            kinds = ["".join(one.itertext()) for one in head.xpath('.//*[contains(@class,"docs-field-type")]')]
            default = next((one.removeprefix("default ") for one in kinds if one.startswith("default ")), "")
            self.fields.append(
                {
                    "name": head.xpath("string(./code)"),
                    "type": next((one for one in kinds if not one.startswith("default ")), ""),
                    "required": bool(of("docs-field-required")),
                    "default": default,
                }
            )
            drop(head)
            return False
        return False

    def read_fold(self, node) -> bool:
        summary = node.find("summary")
        title = norm(self.aside(summary)) if summary is not None else ""
        self.callouts.append(["fold", title])
        if summary is not None:
            drop(summary)
        return False

    def finish(self) -> "Facts":
        self.words = tokens("".join(self.buffer))
        return self


def get_class(node) -> str:
    return node.get("class") or ""


def drop(node) -> None:
    node.drop_tree()


def parse(html: str):
    return lxml.html.fragment_fromstring(html or "<p></p>", create_parent="div")


# ---- addresses ----------------------------------------------------------------------------


def clean(address: str) -> str:
    """One spelling for an address: no final slash, no index.html."""
    address = re.sub(r"(^|/)index\.html$", r"\1", unquote(address))
    return "/" + address.strip("/")


def outside(url: str) -> bool:
    return bool(re.match(r"^(?:[a-z][a-z0-9+.-]*:|//)", url, re.I))


def tidy(url: str) -> str:
    return re.sub(r"/(?=$|[?#])", "", unquote(url).replace("&amp;", "&")).lower()


def github_slug(text: str) -> str:
    return re.sub(r"[^\w\- ]", "", text.strip().lower()).replace(" ", "-")


class Original:
    """The site as its own tool shows it."""

    def __init__(self, data: dict):
        self.data, self.base = data, data["base"]
        self.pages = {page["source"]: page for page in data["pages"]}
        self.by_address = {clean(page["address"]): source for source, page in self.pages.items()}
        self.redirects = {clean(old): new for old, new in data["redirects"]}
        self.files = Path(data["files"])
        self.roots = [Path(root) for root in data.get("publicRoots", [])]
        self.facts = {source: self.read(source) for source in self.pages}

    def find(self, path: str, page: dict, media: bool):
        """The page or file an address leads to, as a reader's browser would find it."""
        if path.startswith("/"):
            inner = path[len(self.base) :] if self.base and path.startswith(self.base + "/") else path
            places = [inner]
        else:
            address = page["address"]
            folder = address if address.endswith("/") else posixpath.dirname(address)
            places = [posixpath.normpath(posixpath.join("/", folder, path))]
            if self.data["tool"] != "mkdocs":
                # The other tools read a relative link from the page's file, not its address.
                local = posixpath.normpath(posixpath.join(posixpath.dirname(page["source"]), path))
                places = ["/" + local, *places, posixpath.normpath(posixpath.join("/", address, path))]
        for place in places:
            source = unquote(place).lstrip("/")
            for name in (source, f"{source}.md", f"{source}.mdx"):
                if name in self.pages:
                    return ["page", name]
            for spelling in (place, re.sub(r"\.(mdx?|html)$", "", place), re.sub(r"(README|index)(\.mdx?)?$", "", place)):
                known = self.by_address.get(clean(spelling)) or self.redirects.get(clean(spelling))
                if known:
                    return ["page", known]
            for root in [self.files, *self.roots]:
                file = root / source
                if source and file.is_file():
                    return ["file", str(file)]
        return ["broken", path]

    def read(self, source: str) -> Facts:
        page = self.pages[source]

        def resolve(url: str, media: bool = False):
            url = url.strip()
            if url.startswith("ref:"):
                path, _, fragment = url[4:].partition("#")
                if path in self.pages:
                    return ["page", path, fragment]
                return ["file", str(self.files / path), fragment]
            if outside(url):
                return ["outside", tidy(url)]
            path, _, fragment = url.partition("#")
            path = path.partition("?")[0]
            if not path:
                return ["page", source, fragment]
            return [*self.find(unquote(path), page, media), fragment]

        facts = Facts(resolve, imported=False)
        root = parse(page["html"])
        facts.children(root)
        facts.finish()
        first = next((one for one in facts.headings if one[0] == 1), None)
        if page.get("titleIsShown") and (self.data["tool"] == "mintlify" or first is None):
            facts.title = norm(page["fallbackTitle"])
        elif first is not None:
            facts.title = first[1]
            at = facts.headings.index(first)
            facts.headings.pop(at)
            facts.words = without(facts.words, first[1].split())
        else:
            facts.title = norm(page["fallbackTitle"])
        facts.headings = [[max(2, level), text] for level, text in facts.headings]
        facts.lede = norm(page["description"]) if page.get("description") else ""
        if self.data["tool"] != "mkdocs":
            seen: Counter = Counter()
            for heading in ([[1, facts.title]] if first else []) + facts.headings:
                slug = github_slug(heading[1].replace(" - ", "-"))
                name = slug if not seen[slug] else f"{slug}-{seen[slug]}"
                seen[slug] += 1
                facts.ids.setdefault(name, heading[1])
        return facts


def without(words: list[str], part: list[str]) -> list[str]:
    """The words without the first place `part` appears, which is where the title was."""
    for at in range(len(words) - len(part) + 1):
        if words[at : at + len(part)] == part:
            return words[:at] + words[at + len(part) :]
    return words


class Import:
    """The site MDX.new built."""

    def __init__(self, folder: Path):
        self.info = json.loads((folder / "build.json").read_text("utf-8"))
        self.site = folder / "dist" / "site"
        self.base = self.info["basePath"].rstrip("/")
        self.routes = {page["route"]: page for page in self.info["pages"]}
        self.redirects = {clean(one["from"]): one["to"] for one in self.info["redirects"]}
        self.errors: dict[str, list[str]] = {}
        for one in self.info["diagnostics"]:
            if one["severity"] == "error":
                self.errors.setdefault(one["file"], []).append(f"{one['code']}: {one['message']}")

    def follow(self, address: str) -> str | None:
        """Where an old address ends up on the new site."""
        address = clean(address)
        if address in self.routes:
            return address
        target = self.redirects.get(address)
        if target is None:
            for old, new in self.redirects.items():
                if old.endswith("*") and address.startswith(old[:-1]):
                    target = new[:-1] + address[len(old) - 1 :].lstrip("/") if new.endswith("*") else new
                    break
        return target if target and clean(target.split("#")[0]) in self.routes else None

    def read(self, route: str, embeds) -> Facts | None:
        file = self.site / route.lstrip("/") / "index.html"
        if not file.is_file():
            return None

        def resolve(url: str, media: bool = False):
            url = url.strip()
            if outside(url):
                return ["outside", tidy(url)]
            path, _, fragment = url.partition("#")
            path = path.partition("?")[0]
            if not path:
                return ["page", route, fragment]
            path = unquote(path)
            if self.base and (path == self.base or path.startswith(self.base + "/")):
                path = path[len(self.base) :] or "/"
            if clean(path) in self.routes and not media:
                return ["page", clean(path), fragment]
            if path.startswith("/") and (self.site / path.lstrip("/")).is_file():
                return ["file", str(self.site / path.lstrip("/")), fragment]
            return ["broken", path, fragment]

        facts = Facts(resolve, imported=True, embeds=embeds)
        root = lxml.html.fromstring(file.read_text("utf-8"))
        article = next(iter(root.xpath("//article")))
        head = article.xpath("./header")[0]
        facts.title = norm("".join(head.xpath(".//h1")[0].itertext()))
        facts.lede = norm("".join(head.xpath('string(.//p[@class="lede"])')))
        facts.children(next(iter(article.xpath('./div[contains(@class,"dx-body")]'))))
        return facts.finish()


# ---- comparing ------------------------------------------------------------------------------

digests: dict[str, str] = {}


def digest(file: str) -> str:
    if file not in digests:
        digests[file] = hashlib.sha256(Path(file).read_bytes()).hexdigest()
    return digests[file]


def same_file(old: str, new: str) -> bool:
    if digest(old) == digest(new):
        return True
    # A picture may be cleaned or made smaller on the way, but keeps its name.
    stem = github_slug(Path(old).stem)
    return bool(stem) and github_slug(Path(new).name).startswith(stem[:40])


def difference(old: list, new: list) -> str:
    """The first place two lists part, short enough to read."""
    at = 0
    while at < min(len(old), len(new)) and old[at] == new[at]:
        at += 1
    show = lambda part: " ".join(str(one) for one in part)[:160]  # noqa: E731
    return f"[{at}] was: {show(old[max(0, at - 3) : at + 9])} | now: {show(new[max(0, at - 3) : at + 9])}"


def same_code(old: str, new: str) -> bool:
    """The same characters. Python-Markdown turns a tab into spaces, so there a tab may be either."""
    if old == new:
        return True
    lines, lines2 = old.split("\n"), new.split("\n")
    if len(lines) != len(lines2):
        return False
    for one, two in zip(lines, lines2):
        if one != two and ("\t" not in two or re.split(r"\s+", one) != re.split(r"\s+", two)):
            return False
    return True


def same_words(old: list[str], new: list[str]) -> bool | None:
    """True when the words are equal. None when the original only shows some list marks as text.

    Python-Markdown leaves "- one" as plain text when no empty line comes before it. The import
    draws the list the writer meant, so those marks are a mistake of the original.
    """
    if old == new:
        return True
    at = 0
    for place, word in enumerate(old):
        if at < len(new) and word == new[at]:
            at += 1
        elif word in ("-", "*", "+") or (word.isdigit() and old[place + 1 : place + 2] == ["."]):
            continue
        elif word == "." and place and old[place - 1].isdigit():
            continue
        else:
            return False
    return None if at == len(new) else False


def lists(old, new) -> str | None:
    return None if old == new else difference(old, new)


class Trial:
    def __init__(self, reference: Path, folder: Path):
        self.old = Original(json.loads(reference.read_text("utf-8")))
        self.new = Import(folder)
        self.place: dict[str, str | None] = {}
        self.moved: set[str] = set()
        by_file = {}
        for route, page in self.new.routes.items():
            by_file[re.sub(r"\.(mdx?|markdown)$", "", page["file"], flags=re.I).lower()] = route
        for source, page in self.old.pages.items():
            found = self.new.follow(page["address"])
            if found is None:
                self.moved.add(source)
                stem = re.sub(r"\.(mdx?|markdown)$", "", source, flags=re.I).lower()
                found = by_file.get(stem) or by_file.get(re.sub(r"(^|/)readme$", r"\1index", stem))
            self.place[source] = clean(found.split("#")[0]) if found else None
        self.pages: dict[str, Facts | None] = {}
        for source, route in self.place.items():
            embeds = frozenset(self.moved_target(one) for one in self.old.facts[source].embedded)
            self.pages[source] = self.new.read(route, embeds) if route else None
        self.sidebar()

    def moved_target(self, target) -> tuple:
        if target[0] == "page":
            return ("page", self.place.get(target[1]))
        return tuple(target[:2])

    # ---- the sidebar -------------------------------------------------------------------

    def sidebar(self) -> None:
        shown: list[dict] = []

        def walk(items, trail) -> None:
            for item in items:
                if item.get("children") is not None:
                    inner = [*trail, item["title"]]
                    if item.get("route"):
                        shown.append({"route": item["route"], "label": item["title"], "trail": inner, "own": True})
                    walk(item["children"], inner)
                elif item.get("route"):
                    shown.append({"route": item["route"], "label": item["title"], "trail": trail})

        walk(self.new.info["nav"], [])
        self.shown = {}
        for at, one in enumerate(shown):
            self.shown.setdefault(clean(one["route"]), []).append({**one, "at": at})
        self.listed: dict[str, list[dict]] = {}
        groups: dict[str, list[tuple[str, int]]] = {}
        for one in self.old.data["nav"]:
            self.listed.setdefault(one["source"], []).append(one)
            here = self.shown.get(self.place.get(one["source"]) or "?")
            if here:
                groups.setdefault(one["group"], []).append((one["source"], here[0]["at"]))
        # The pages that keep their order are the longest run that rises; the others moved.
        self.ordered: set[str] = set()
        for pairs in groups.values():
            tails, back, ends = [], [], []
            for at, (_, value) in enumerate(pairs):
                slot = bisect_left(tails, value)
                back.append(ends[slot - 1] if slot else None)
                if slot == len(tails):
                    tails.append(value)
                    ends.append(at)
                else:
                    tails[slot], ends[slot] = value, at
            at = ends[-1] if ends else None
            while at is not None:
                self.ordered.add(pairs[at][0])
                at = back[at]

    def navigation(self, source: str) -> str | None:
        wanted, shown = self.listed.get(source, []), self.shown.get(self.place[source] or "?", [])
        if not wanted:
            return "it is in the sidebar, and was not before" if shown else None
        if not shown:
            return "it is not in the sidebar"
        for old in wanted:
            for new in shown:
                trail = [norm(one) for one in old["trail"]]
                labels = {norm(old["label"])} | ({trail[-1]} if new.get("own") and trail else set())
                if trail == [norm(one) for one in new["trail"]] and norm(new["label"]) in labels:
                    return None if source in self.ordered else "its place in the order changed"
        old, new = wanted[0], shown[0]
        if [norm(one) for one in old["trail"]] != [norm(one) for one in new["trail"]]:
            return f"section was: {' > '.join(old['trail'])} | now: {' > '.join(new['trail'])}"
        return f"label was: {old['label']} | now: {new['label']}"

    # ---- one page ------------------------------------------------------------------------

    def link(self, old, new) -> bool:
        if old[0] == "broken":
            return True
        if old[0] == "outside":
            return new[0] == "outside" and new[1] == old[1]
        if old[0] == "file":
            return new[0] == "file" and same_file(old[1], new[1])
        if new[0] != "page" or new[1] != self.place.get(old[1]):
            return False
        fragment = unquote(old[2]) if len(old) > 2 else ""
        there = self.old.facts[old[1]].ids
        if not fragment or fragment not in there:
            return True
        here = self.pages.get(old[1])
        found = here.ids if here else {}
        wanted = there[fragment]
        got = unquote(new[2]) if len(new) > 2 else ""
        if wanted is not None and wanted == self.old.facts[old[1]].title and wanted not in found.values():
            return True  # a link to the page's own title is a link to the top of the page
        return got in found and (wanted is None or found[got] == wanted)

    def check(self, source: str) -> dict[str, str]:
        page, old, new = self.old.pages[source], self.old.facts[source], self.pages[source]
        failed: dict[str, str] = {}
        route = self.place[source]
        if new is None:
            return {"builds": "the page is not on the new site"}
        errors = self.new.errors.get(self.new.routes[route]["source"]) if route in self.new.routes else None
        if errors:
            failed["builds"] = " | ".join(errors[:3])[:300]
        if source in self.moved:
            failed["address"] = f"{page['address']} leads nowhere (the page is at {route})"
        if old.title and old.title != new.title:
            failed["title"] = f"was: {old.title} | now: {new.title}"
        words = same_words(old.words, new.words)
        if words is None:
            new.allowed.add("a list the original did not draw")
        problem = difference(old.words, new.words) if words is False else None
        meta = norm(page.get("metaDescription") or "")
        if not old.lede and new.lede and new.lede == meta:
            new.allowed.add("the page's own description under its title")
        elif (old.lede or "") != (new.lede or ""):
            problem = problem or f"line under the title was: {(old.lede or '')[:80]} | now: {(new.lede or '')[:80]}"
        if problem:
            failed["text"] = problem
        elif lists(old.footnotes, new.footnotes) or lists(old.tips, new.tips) or lists(old.fields, new.fields):
            failed["text"] = lists([*old.footnotes, *old.tips, *old.fields], [*new.footnotes, *new.tips, *new.fields])
        if lists(old.headings, new.headings):
            failed["headings"] = lists(old.headings, new.headings)
        self.check_code(old, new, failed)
        if lists(old.tables, new.tables):
            failed["tables"] = lists(old.tables, new.tables)
        self.check_images(old, new, failed)
        self.check_links(old, new, failed)
        self.check_callouts(old, new, failed)
        if lists(old.tabs, new.tabs):
            failed["tabs"] = lists(old.tabs, new.tabs)
        if lists(old.math, new.math):
            failed["math"] = lists(old.math, new.math)
        problem = self.navigation(source)
        if problem:
            failed["navigation"] = problem
        for before, target in self.old.data["redirects"]:
            if target == source:
                found = self.new.follow(before)
                if not found or clean(found.split("#")[0]) != route:
                    failed["redirects"] = f"{before} leads nowhere"
        if page["needs"] or new.unknown:
            failed["left behind"] = "; ".join([*page["needs"], *new.unknown])[:300]
        return failed

    @staticmethod
    def check_code(old, new, failed) -> None:
        if len(old.code) != len(new.code):
            failed["code"] = f"there were {len(old.code)} blocks | now {len(new.code)}"
            return
        for (text, title, language), (text2, title2, language2) in zip(old.code, new.code):
            if not same_code(text, text2):
                failed["code"] = difference(text.split("\n"), text2.split("\n"))
            elif title and norm(title) != norm(title2):
                failed["code"] = f"title was: {title} | now: {title2}"
            elif language and not language2:
                failed["code"] = "a block lost its language"
            else:
                continue
            return

    def check_images(self, old, new, failed) -> None:
        if len(old.images) != len(new.images) or lists(
            [self.moved_target(one) for one in old.embedded], [tuple(one) for one in new.embedded]
        ):
            failed["images"] = f"there were {len(old.images)} + {len(old.embedded)} | now {len(new.images)} + {len(new.embedded)}"
            return
        for (kind, target, alt, mode), (kind2, target2, alt2, mode2) in zip(old.images, new.images):
            if kind != kind2 or alt != alt2 or mode != mode2:
                failed["images"] = f"was: {kind} {alt} {mode} | now: {kind2} {alt2} {mode2}"
            elif target[0] != "broken" and not self.link(target, target2):
                failed["images"] = f"was: {Path(target[1]).name} | now: {target2[0]} {Path(target2[1]).name}"
            else:
                continue
            return

    def check_links(self, old, new, failed) -> None:
        texts, now = [one[0] for one in old.links], list(new.links)
        if texts != [one[0] for one in now]:
            # A web address written out in the text may have become clickable.
            left, kept = Counter(texts), []
            for one in now:
                bare = one[1][0] == "outside" and norm(re.sub(r"^(mailto:|https?://)", "", one[1][1])) == norm(
                    re.sub(r"^https?:/{2}|/(?=$|[?#])", "", one[0].replace(" ", ""))
                ).lower()
                if left[one[0]]:
                    left[one[0]] -= 1
                elif bare:
                    new.allowed.add("a written-out address became clickable")
                    continue
                kept.append(one)
            now = kept
        texts2 = [one[0] for one in now]
        if texts != texts2:
            failed["links"] = difference(texts, texts2)
            return
        for (text, target), (_, target2) in zip(old.links, now):
            if not self.link(target, target2):
                show = [target[0], self.place.get(target[1]) if target[0] == "page" else target[1], *target[2:]]
                failed["links"] = f"{text[:60]} was: {show} | now: {target2}"
                return

    @staticmethod
    def check_callouts(old, new, failed) -> None:
        if [one[0] for one in old.callouts] != [one[0] for one in new.callouts]:
            failed["callouts"] = difference([one[0] for one in old.callouts], [one[0] for one in new.callouts])
            return
        for before, after in zip(old.callouts, new.callouts):
            if before[1] and before[1].lower() not in {one.lower() for one in after[1:]}:
                failed["callouts"] = f"title was: {before[1]} | now: {after[1:]}"
                return


def align_titles(trial: Trial) -> None:
    """A callout title written as a bold first line is a title, not extra words on the page."""
    for source, new in trial.pages.items():
        if new is None:
            continue
        for before, after in zip(trial.old.facts[source].callouts, new.callouts):
            if len(after) == 3 and after[2] and before[1].lower() == after[2].lower() != after[1].lower():
                new.words = without(new.words, after[2].split())


def main() -> None:
    reference, folder, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    if not (folder / "build.json").exists():
        data = json.loads(reference.read_text("utf-8"))
        why = (folder / "failed.txt").read_text("utf-8")[:300] if (folder / "failed.txt").exists() else "no build"
        pages = {page["source"]: {"builds": f"the site was not built: {why}"} for page in data["pages"]}
        info = {"passedWithoutAllowances": 0, "allowances": {}, "siteErrors": [why]}
    else:
        trial = Trial(reference, folder)
        align_titles(trial)
        pages = {source: trial.check(source) for source in trial.old.pages}
        site_errors = [f for f in trial.new.errors if not re.search(r"\.(mdx?|markdown)$", f, re.I)]
        ids = [(name, source) for source, facts in trial.old.facts.items() for name, text in facts.ids.items() if text]
        kept = sum(1 for name, source in ids if trial.pages[source] and name in trial.pages[source].ids)
        allowed = Counter(
            name for source, failed in pages.items() if not failed for name in trial.pages[source].allowed
        )
        strict = sum(1 for source, failed in pages.items() if not failed and not trial.pages[source].allowed)
        info = {"passedWithoutAllowances": strict, "allowances": dict(allowed.most_common()), "siteErrors": site_errors, "headingAddresses": len(ids), "headingAddressesKept": kept}
    checks = Counter(name for failed in pages.values() for name in failed)
    out.write_text(
        json.dumps(
            {
                "pages": len(pages),
                "passed": sum(1 for failed in pages.values() if not failed),
                "failedBy": dict(checks.most_common()),
                "onlyFailure": dict(Counter(next(iter(f)) for f in pages.values() if len(f) == 1).most_common()),
                **info,
                "detail": pages,
            },
            ensure_ascii=False,
            indent=1,
        ),
        "utf-8",
    )


etree.set_default_parser(etree.XMLParser(resolve_entities=False, no_network=True))
main()
