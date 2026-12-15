"""Source-bound named-type experiment; never changes installed vendor files."""

import hashlib
import re

PATTERN = re.compile(
    r"(?ms)^  readonly property QtObject ([a-zA-Z][a-zA-Z0-9]*): QtObject \{\n(.*?)^  \}"
)
EXPECTED = {
    "Style.qml": ("spacing", "font", "bar"),
    "Color.qml": (
        "bar",
        "popups",
        "tooltip",
        "notifications",
        "menu",
        "polkit",
        "lock",
        "imagePicker",
    ),
}


def type_groups(text):
    """Give each anonymous QtObject token group a named component type.

    qmllint cannot see members of `readonly property QtObject x: QtObject {...}`;
    a named inline component makes them visible. No source pinning happens here.
    """
    groups = []

    def replace(match):
        field, body = match.groups()
        typename = field[0].upper() + field[1:] + "Tokens"
        assert "component " + typename not in text
        groups.append(
            {
                "name": field,
                "type": typename,
                "body_sha256": hashlib.sha256(body.encode()).hexdigest(),
                "fields": re.findall(
                    r"(?m)^    (?:readonly )?property [A-Za-z][A-Za-z0-9]* ([A-Za-z][A-Za-z0-9]*):",
                    body,
                ),
            }
        )
        return (
            "  component "
            + typename
            + ": QtObject {\n"
            + body
            + "  }\n"
            + "  readonly property "
            + typename
            + " "
            + field
            + ": "
            + typename
            + " {}"
        )

    result = PATTERN.sub(replace, text)
    if result.startswith("pragma Singleton\n") and "pragma ComponentBehavior:" not in result:
        result = result.replace(
            "pragma Singleton\n", "pragma Singleton\npragma ComponentBehavior: Bound\n", 1
        )
    return result, groups


def refine(name, source, expected_sha256):
    assert hashlib.sha256(source).hexdigest() == expected_sha256, (
        "Unsupported vendor source"
    )
    text = source.decode("utf-8")
    assert text.startswith("pragma Singleton\n")
    assert "pragma ComponentBehavior:" not in text
    result, groups = type_groups(text)
    assert tuple(group["name"] for group in groups) == EXPECTED[name]
    return result.encode("utf-8"), groups
