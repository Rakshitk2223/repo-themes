#!/usr/bin/env python3
"""vtheme: one VS Code colour theme per project, with no two projects sharing a theme.

  vtheme                list which project uses which theme, plus the dark themes still free
  vtheme <name>         give the current repo that theme (partial name ok: `vtheme bordo`);
                        refuses if another project already uses it
  vtheme --all          also show light themes as free options
  vtheme --auto         if this repo (under ~/Projects) has no theme, give it the next free one
                        from AUTO_POOL; silent otherwise. Run by a Claude Code SessionStart hook.
"""
import glob, json, os, re, sys

HOME = os.path.expanduser("~")
ROOT = os.environ.get("VTHEME_ROOT", os.path.join(HOME, "Projects"))  # override only for testing
BUILTIN_DIRS = [os.path.join(base, "Visual Studio Code.app/Contents/Resources/app/extensions")
                for base in (os.path.join(HOME, "Applications"), "/Applications")]
EXT_DIR = os.path.join(HOME, ".vscode", "extensions")

# Spare themes for --auto, warmest and softest first (dark, low-to-mid contrast). Garish and
# high-contrast themes (Red, Abyss, Tomorrow Night Blue, Ayu Dark) are left out on purpose.
AUTO_POOL = [
    "Gruvbox Dark Hard", "Sonokai", "Bearded Theme Monokai Stone", "Sonokai Atlantis",
    "Sonokai Andromeda", "Catppuccin Macchiato", "Bearded Theme Arc Eggplant", "Bearded Theme Void",
    "Bearded Theme feat. Will", "Bearded Theme Black & Amethyst Soft", "Bearded Theme Monokai Metallian",
    "Bearded Theme Anthracite", "Bearded Theme Black & Diamond Soft", "Bearded Theme Oceanic",
    "Bearded Theme Altica", "Bearded Theme Arc", "Bearded Theme Arc EolStorm",
    "Bearded Theme Aquarelle Hydrangea", "Bearded Theme Stained Blue", "Ayu Mirage",
    "Bearded Theme Solarized",
]


def extension_packages():
    """package.json of every built-in extension plus every user extension VS Code still has installed."""
    pkgs = [p for d in BUILTIN_DIRS for p in glob.glob(f"{d}/*/package.json")]
    registry = os.path.join(EXT_DIR, "extensions.json")
    if os.path.exists(registry):  # skips folders of uninstalled extensions that linger until restart
        for e in json.load(open(registry)):
            pkgs.append(os.path.join(EXT_DIR, e.get("relativeLocation", ""), "package.json"))
    return [p for p in pkgs if os.path.exists(p)]


def load_jsonc(path):
    text = open(path).read()
    text = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*|/\*.*?\*/', lambda m: m.group(1) or "", text, flags=re.S)
    text = re.sub(r",(\s*[}\]])", r"\1", text)
    return json.loads(text) if text.strip() else {}


def installed_themes():
    """{label: is_dark} for every theme VS Code knows about (built-in + extensions)."""
    out = {}
    for pkg in extension_packages():
        try:
            data = json.load(open(pkg))
        except (OSError, ValueError) as e:
            print(f"vtheme: skipping unreadable {pkg}: {e}", file=sys.stderr)
            continue
        nls = {}
        nls_path = os.path.join(os.path.dirname(pkg), "package.nls.json")
        if os.path.exists(nls_path):
            nls = json.load(open(nls_path))
        for t in data.get("contributes", {}).get("themes", []):
            # VS Code stores a theme by its id when it has one, otherwise by its label.
            label = t.get("id") or t.get("label")
            if label and label.startswith("%"):
                v = nls.get(label.strip("%"), label)
                label = v.get("message") if isinstance(v, dict) else v
            if label:
                out[label] = t.get("uiTheme", "vs-dark") in ("vs-dark", "hc-black")
    return out


def project_themes():
    """{repo path: theme} for every repo under ~/Projects that sets a workspace theme."""
    found = {}
    skip = {"node_modules", ".git", ".venv", "venv", "__pycache__", "dist", "build", ".next"}
    paths = []
    for d, dirs, _ in os.walk(ROOT):
        dirs[:] = [x for x in dirs if x not in skip]
        if os.path.basename(d) == ".vscode" and os.path.exists(os.path.join(d, "settings.json")):
            paths.append(os.path.join(d, "settings.json"))
    for s in paths:
        try:
            theme = load_jsonc(s).get("workbench.colorTheme")
        except (OSError, ValueError) as e:
            print(f"vtheme: skipping unreadable {s}: {e}", file=sys.stderr)
            continue
        if theme:
            found[os.path.dirname(os.path.dirname(s))] = theme
    return found


def assert_safe_target(root, path):
    """Refuse to write through symlinks or outside the repo (a cloned repo could point
    .vscode/settings.json or .git/info/exclude at a file like ~/.zshrc)."""
    p = path
    while p.startswith(root) and p != root:
        if os.path.islink(p):
            sys.exit(f"vtheme: refusing to write through a symlink: {p}")
        p = os.path.dirname(p)
    parent = os.path.dirname(path)
    if os.path.exists(parent):
        real_root, real_parent = os.path.realpath(root), os.path.realpath(parent)
        if real_parent != real_root and not real_parent.startswith(real_root + os.sep):
            sys.exit(f"vtheme: refusing to write outside the repo: {path}")


def repo_root():
    """Nearest folder upward that holds .git; the current folder if none."""
    d = os.getcwd()
    while d != os.path.dirname(d):
        if os.path.exists(os.path.join(d, ".git")):
            return d
        d = os.path.dirname(d)
    return os.getcwd()


def show(include_light):
    taken = project_themes()
    themes = installed_themes()
    w = max([len(os.path.relpath(p, ROOT)) for p in taken] + [10])
    print("Taken:")
    for p, t in sorted(taken.items(), key=lambda x: x[0].lower()):
        print(f"  {os.path.relpath(p, ROOT):<{w}}  {t}")
    free = sorted(l for l, dark in themes.items() if l not in taken.values() and (dark or include_light))
    print(f"\nFree ({'all' if include_light else 'dark'}):")
    for l in free:
        print(f"  {l}")


def assign(query, out=print):
    themes = installed_themes()
    q = query.lower()
    hits = [l for l in themes if l.lower() == q] or [l for l in themes if q in l.lower()]
    if not hits:
        sys.exit(f"vtheme: no installed theme matches '{query}'. Run `vtheme --all` to see them.")
    if len(hits) > 1:
        sys.exit("vtheme: '%s' matches several themes, be more specific:\n  %s" % (query, "\n  ".join(sorted(hits))))
    theme = hits[0]
    root = repo_root()
    for p, t in project_themes().items():
        if t == theme and os.path.realpath(p) != os.path.realpath(root):
            sys.exit(f"vtheme: '{theme}' is already used by {os.path.relpath(p, ROOT)}. Pick another (`vtheme` lists free ones).")

    path = os.path.join(root, ".vscode", "settings.json")
    assert_safe_target(root, path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = load_jsonc(path) if os.path.exists(path) else {}
    data["workbench.colorTheme"] = theme
    with open(path, "w") as f:
        json.dump(data, f, indent=4)
        f.write("\n")

    # Keep it out of git: exclude if untracked, warn if the file is already committed.
    git = os.path.join(root, ".git")
    if os.path.isdir(git):
        index = os.path.join(git, "index")
        tracked = os.path.exists(index) and b".vscode/settings.json" in open(index, "rb").read()
        if tracked:
            out("note: .vscode/settings.json is committed in this repo, so this shows as a change.\n"
                  "      To keep it local: git update-index --skip-worktree .vscode/settings.json")
        else:
            ignores = ""
            for f in (os.path.join(git, "info", "exclude"), os.path.join(root, ".gitignore")):
                if os.path.exists(f):
                    ignores += open(f).read()
            if re.search(r"^!/?\.vscode/(settings\.json|\*\*?)?\s*$", ignores, flags=re.M):
                # The repo tracks .vscode/settings.json on purpose. A .gitignore inside .vscode/
                # outranks the root one, so this hides the theme file on this machine only.
                nested = os.path.join(root, ".vscode", ".gitignore")
                cur = open(nested).read() if os.path.exists(nested) else ""
                if not re.search(r"^settings\.json$", cur, flags=re.M):
                    assert_safe_target(root, nested)
                    with open(nested, "a") as f:
                        f.write("settings.json\n.gitignore\n")
            elif not re.search(r"^/?\.vscode/?(\*|settings\.json)?\s*$", ignores, flags=re.M):
                exclude = os.path.join(git, "info", "exclude")
                assert_safe_target(root, exclude)
                os.makedirs(os.path.dirname(exclude), exist_ok=True)
                with open(exclude, "a") as f:
                    f.write(".vscode/\n")
    out(f"{os.path.relpath(root, ROOT)} -> {theme}  (applies instantly if the window is open)")


def auto():
    """Give the current repo a theme if it lives under ~/Projects and has none. Never fails loudly."""
    root = os.path.realpath(repo_root())
    if not root.startswith(os.path.realpath(ROOT) + os.sep) or not os.path.exists(os.path.join(root, ".git")):
        return
    taken = {os.path.realpath(p): t for p, t in project_themes().items()}
    if root in taken:
        return
    installed = installed_themes()
    free = [t for t in AUTO_POOL if t in installed and t not in taken.values()]
    if not free:
        print(json.dumps({"systemMessage": "vtheme: no free themes left in AUTO_POOL; run `vtheme` and pick one by hand."}))
        return
    lines = []
    assign(free[0], out=lines.append)
    print(json.dumps({"systemMessage": "New repo, new theme: " + " / ".join(lines)}))


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args == ["--all"]:
        show("--all" in args)
    elif args == ["--auto"]:
        auto()
    elif args[0] in ("-h", "--help"):
        print(__doc__)
    else:
        assign(" ".join(args))
