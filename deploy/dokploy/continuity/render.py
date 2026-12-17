"""Render a private staging bundle. Never install units or modify an active runtime."""

import argparse
import hashlib
import json
from pathlib import Path
import re


def checked(value, pattern):
    if not isinstance(value, str) or not re.fullmatch(pattern, value):
        raise ValueError("invalid staging setting")
    return value


def absolute(value):
    checked(value, r"(/[A-Za-z0-9._-]+)+")
    if any(part in (".", "..") for part in value.split("/")):
        raise ValueError("invalid directory")
    return value


def render(config, site, output):
    # Require an independent operator pin before substituting into shell, Python,
    # Traefik rules or systemd. Never iterate over arbitrary private agent keys.
    if config["branch"] != "dev" or site["environment"] != "staging":
        raise ValueError("staging dev only")
    if any(config[k] != site[k] for k in ("project", "public_origin", "runtime", "network", "repo")):
        raise ValueError("agent does not match staging settings")
    name = r"[a-z0-9][a-z0-9_-]*"
    origin = checked(site["public_origin"], r"https://staging(?:[.-][a-z0-9-]+)+")
    prune = site.get("prune_default_builder", False)
    if type(prune) is not bool:
        raise ValueError("expected boolean cache policy")
    fields = dict(
        HOST=origin[8:],
        PROJECT=checked(site["project"], name),
        RUNTIME=absolute(site["runtime"]),
        REPO=absolute(site["repo"]),
        NETWORK=checked(site["network"], name),
        USER=checked(site["user"], name),
        VOLUME_PREFIX=checked(site["volume_prefix"], name),
        GREEN=checked(site["green_project"], name),
        PRUNE_CACHE="yes" if prune else "no",
    )
    if fields["GREEN"] == fields["PROJECT"] or not fields["GREEN"].endswith("-green"):
        raise ValueError("green project must be distinct and end in -green")
    if fields["USER"] == "root" or fields["RUNTIME"] == fields["REPO"]:
        raise ValueError("use an unprivileged staging runtime")
    output.mkdir(mode=0o700, exist_ok=False)
    sums = []
    for template in sorted(Path(__file__).with_name("templates").glob("*.in")):
        target = output / template.stem
        text = re.sub(r"@([A-Z_]+)@", lambda m: fields[m[1]], template.read_text())
        if target.suffix == ".py":
            compile(text, target.name, "exec")
        data = text.encode()
        target.write_bytes(data)
        target.chmod(0o700 if target.name == "ssh-entry" else 0o600)
        sums.append(f"{hashlib.sha256(data).hexdigest()}  {target.name}\n")
    (output / "SHA256SUMS").write_text("".join(sums))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("agent", "site", "output"):
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    render(json.loads(args.agent.read_text()), json.loads(args.site.read_text()), args.output)
