#!/usr/bin/env python3
"""Print the steps of a Woodpecker pipeline file as JSON for scripts/test-headless.

Standard library only, so local runs need no YAML package. It reads the block
YAML subset used by .woodpecker/*.yml (mappings, sequences, plain and quoted
scalars, `|`/`|-` block scalars and flow sequences) and refuses anything else,
including step fields it cannot reproduce locally, instead of guessing.
"""

import json
import re
import sys
from pathlib import Path

STEP_FIELDS = {
    "name",
    "image",
    "commands",
    "environment",
    "network_mode",
    "backend_options",
    "failure",
}


class Unsupported(ValueError):
    pass


def _scalar(text, where):
    text = text.strip()
    if text.startswith("'"):
        if not text.endswith("'") or len(text) < 2:
            raise Unsupported(f"{where}: unterminated single-quoted scalar")
        return text[1:-1].replace("''", "'")
    if text.startswith('"'):
        try:
            value = json.loads(text)
        except json.JSONDecodeError as error:
            raise Unsupported(f"{where}: unsupported double-quoted scalar") from error
        if not isinstance(value, str):
            raise Unsupported(f"{where}: unsupported double-quoted scalar")
        return value
    if text.startswith("[") and text.endswith("]"):
        inner = text[1:-1].strip()
        return [_scalar(item, where) for item in inner.split(",")] if inner else []
    if text[:1] in "{&*!%@`|>":
        raise Unsupported(f"{where}: unsupported YAML construct {text[:1]!r}")
    return re.sub(r"\s+#.*$", "", text)


class Parser:
    def __init__(self, text, path):
        self.path = path
        self.lines = []
        for number, raw in enumerate(text.splitlines(), 1):
            if "\t" in raw[: len(raw) - len(raw.lstrip())]:
                raise Unsupported(f"{path}:{number}: tab indentation")
            self.lines.append((number, raw))
        self.index = 0

    def _skip(self):
        while self.index < len(self.lines):
            stripped = self.lines[self.index][1].strip()
            if stripped and not stripped.startswith("#"):
                return
            self.index += 1

    def _peek(self):
        self._skip()
        if self.index >= len(self.lines):
            return None
        number, raw = self.lines[self.index]
        return number, len(raw) - len(raw.lstrip(" ")), raw.strip()

    def parse(self):
        first = self._peek()
        if first is None:
            raise Unsupported(f"{self.path}: empty pipeline")
        value = self._node(first[1])
        if self._peek() is not None:
            number = self._peek()[0]
            raise Unsupported(f"{self.path}:{number}: unexpected indentation")
        return value

    def _node(self, indent):
        number, column, text = self._peek()
        if column != indent:
            raise Unsupported(f"{self.path}:{number}: unexpected indentation")
        return self._sequence(indent) if text.startswith("- ") or text == "-" else self._mapping(indent)

    def _block(self, indent, keep):
        lines = []
        block_indent = None
        while self.index < len(self.lines):
            number, raw = self.lines[self.index]
            if raw.strip():
                column = len(raw) - len(raw.lstrip(" "))
                if column <= indent:
                    break
                if block_indent is None:
                    block_indent = column
                if column < block_indent:
                    raise Unsupported(f"{self.path}:{number}: block scalar indentation")
                lines.append(raw[block_indent:])
            else:
                lines.append("")
            self.index += 1
        while lines and not lines[-1]:
            lines.pop()
        return "\n".join(lines) + ("\n" if keep and lines else "")

    def _value(self, rest, indent, where):
        if rest in ("|", "|-"):
            return self._block(indent, rest == "|")
        if rest:
            return _scalar(rest, where)
        following = self._peek()
        if following is None or following[1] <= indent:
            return None
        return self._node(following[1])

    def _mapping(self, indent):
        result = {}
        while True:
            peeked = self._peek()
            if peeked is None or peeked[1] < indent:
                return result
            number, column, text = peeked
            where = f"{self.path}:{number}"
            if column != indent or text.startswith("- "):
                raise Unsupported(f"{where}: unexpected indentation")
            match = re.fullmatch(r"([A-Za-z_][A-Za-z0-9_.-]*):(?:\s+(.*))?", text)
            if not match:
                raise Unsupported(f"{where}: unsupported mapping entry")
            key, rest = match.group(1), (match.group(2) or "").strip()
            if key in result:
                raise Unsupported(f"{where}: duplicate key {key}")
            self.index += 1
            result[key] = self._value(rest, indent, where)

    def _sequence(self, indent):
        result = []
        while True:
            peeked = self._peek()
            if peeked is None or peeked[1] < indent:
                return result
            number, column, text = peeked
            where = f"{self.path}:{number}"
            if column != indent or not (text.startswith("- ") or text == "-"):
                if column == indent:
                    return result
                raise Unsupported(f"{where}: unexpected indentation")
            rest = text[1:].strip()
            if re.match(r"[A-Za-z_][A-Za-z0-9_.-]*:(\s|$)", rest):
                # A mapping item: re-read its first line at the item's indentation.
                item_indent = indent + 2
                self.lines[self.index] = (number, " " * item_indent + rest)
                result.append(self._mapping(item_indent))
            else:
                self.index += 1
                result.append(self._value(rest, indent, where))


def _strings(value, where):
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise Unsupported(f"{where}: expected a list of strings")
    return value


def pipeline(path):
    path = Path(path)
    document = Parser(path.read_text(encoding="utf-8"), path).parse()
    if not isinstance(document, dict) or not isinstance(document.get("steps"), list):
        raise Unsupported(f"{path}: pipeline has no step list")
    events = set()
    for condition in document.get("when") or []:
        event = condition.get("event") if isinstance(condition, dict) else None
        events.update([event] if isinstance(event, str) else event or [])
    steps = []
    for position, step in enumerate(document["steps"], 1):
        where = f"{path} step {position}"
        if not isinstance(step, dict):
            raise Unsupported(f"{where}: step is not a mapping")
        unknown = sorted(set(step) - STEP_FIELDS)
        if unknown:
            raise Unsupported(f"{where}: cannot reproduce step fields {', '.join(unknown)}")
        for required in ("name", "image", "commands"):
            if not step.get(required):
                raise Unsupported(f"{where}: missing {required}")
        environment = step.get("environment") or {}
        if not isinstance(environment, dict) or not all(
            isinstance(value, str) for value in environment.values()
        ):
            raise Unsupported(f"{where}: environment values must be strings")
        user = "root"
        options = step.get("backend_options")
        if options is not None:
            if set(options) != {"docker"} or set(options["docker"] or {}) != {"user"}:
                raise Unsupported(f"{where}: only backend_options.docker.user is supported")
            user = options["docker"]["user"]
            if not re.fullmatch(r"[0-9]+:[0-9]+", user):
                raise Unsupported(f"{where}: user must be numeric uid:gid")
        network = step.get("network_mode") or "default"
        if network not in ("default", "none"):
            raise Unsupported(f"{where}: unsupported network_mode {network}")
        failure = step.get("failure") or "fail"
        if failure not in ("fail", "ignore"):
            raise Unsupported(f"{where}: unsupported failure policy {failure}")
        steps.append(
            {
                "name": step["name"],
                "image": step["image"],
                "commands": _strings(step["commands"], where),
                "environment": environment,
                "network": network,
                "user": user,
                "failure": failure,
            }
        )
    return {"events": sorted(events), "steps": steps}


def main(argv):
    if len(argv) != 2:
        print("Usage: woodpecker-steps.py <pipeline.yml>", file=sys.stderr)
        return 2
    try:
        print(json.dumps(pipeline(argv[1])))
    except (OSError, UnicodeDecodeError, Unsupported) as error:
        print(f"woodpecker-steps: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
