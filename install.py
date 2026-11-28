#!/usr/bin/env python3
"""Set up Repo Themes on this machine. Safe to run again; it only adds what is missing.

  python3 install.py              vtheme command + Claude Code auto-theme hook + extension
  python3 install.py --themes     also install the warm theme packs the picker draws from

What it does:
  1. Links ~/.claude/scripts/vtheme.py to cli/vtheme.py in this repo (one copy, kept in git).
  2. Adds `vtheme` to zsh (~/.zshrc) and PowerShell (pwsh profile).
  3. Adds the Claude Code SessionStart hook that gives new repos a free theme.
  4. Builds the VS Code extension and installs it.
"""
import json, os, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser("~")
CLI = os.path.join(HERE, "cli", "vtheme.py")
LINK = os.path.join(HOME, ".claude", "scripts", "vtheme.py")
SETTINGS = os.path.join(HOME, ".claude", "settings.json")
HOOK_CMD = "python3 ~/.claude/scripts/vtheme.py --auto 2>/dev/null || true"
ZSHRC = os.path.join(HOME, ".zshrc")
PWSH_PROFILE = os.path.join(HOME, ".config", "powershell", "Microsoft.PowerShell_profile.ps1")
THEME_PACKS = ["jdinhlife.gruvbox", "sainnhe.everforest", "mvllow.rose-pine", "qufiwefefwoyn.kanagawa",
               "beardedbear.beardedtheme", "sainnhe.gruvbox-material", "sainnhe.sonokai", "teabyii.ayu",
               "catppuccin.catppuccin-vsc"]


def step(msg):
    print(f"  - {msg}")


def link_cli():
    os.makedirs(os.path.dirname(LINK), exist_ok=True)
    if os.path.islink(LINK) and os.path.realpath(LINK) == os.path.realpath(CLI):
        return step("vtheme already linked")
    if os.path.exists(LINK) or os.path.islink(LINK):
        os.replace(LINK, LINK + ".bak")
        step(f"old {LINK} kept as vtheme.py.bak")
    os.symlink(CLI, LINK)
    step(f"linked {LINK} -> {CLI}")


def add_line(path, marker, block, label):
    text = open(path).read() if os.path.exists(path) else ""
    if marker in text:
        return step(f"{label} already has vtheme")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "a") as f:
        f.write(("\n" if text and not text.endswith("\n") else "") + block)
    step(f"added vtheme to {label}")


def add_hook():
    data = json.load(open(SETTINGS)) if os.path.exists(SETTINGS) else {}
    hooks = data.setdefault("hooks", {}).setdefault("SessionStart", [])
    if any("vtheme.py --auto" in h.get("command", "") for e in hooks for h in e.get("hooks", [])):
        return step("Claude Code hook already present")
    hooks.append({"hooks": [{"type": "command", "command": HOOK_CMD, "timeout": 10}]})
    shutil.copyfile(SETTINGS, SETTINGS + ".bak") if os.path.exists(SETTINGS) else None
    with open(SETTINGS, "w") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
    step("added Claude Code SessionStart hook (open /hooks once to load it)")


def code(*args):
    exe = shutil.which("code")
    if not exe:
        step("VS Code's `code` command not found: skipped (VS Code > Shell Command: Install 'code' command)")
        return False
    subprocess.run([exe, *args], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return True


def install_extension():
    npm = shutil.which("npm")
    if not npm:
        return step("npm not found: skipped building the extension")
    subprocess.run([npm, "run", "package"], cwd=HERE, check=True, stdout=subprocess.DEVNULL)
    if code("--install-extension", os.path.join(HERE, "dist", "repo-themes.vsix"), "--force"):
        step("installed the Repo Themes extension (reload VS Code windows)")


def main():
    print("Repo Themes setup")
    link_cli()
    add_line(ZSHRC, "vtheme", "alias vtheme='python3 ~/.claude/scripts/vtheme.py'\n", "~/.zshrc")
    add_line(PWSH_PROFILE, "vtheme",
             '# vtheme: one VS Code theme per project, no duplicates (repo-themes/cli/vtheme.py)\n'
             'function vtheme { python3 (Join-Path $HOME ".claude/scripts/vtheme.py") @args }\n',
             "PowerShell profile")
    add_hook()
    install_extension()
    if "--themes" in sys.argv:
        for e in THEME_PACKS:
            code("--install-extension", e)
        step(f"installed {len(THEME_PACKS)} theme packs")
    print("Done.")


if __name__ == "__main__":
    main()
