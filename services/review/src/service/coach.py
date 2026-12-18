"""The coach's lines (v1.5): a template sentence per key moment, with the move, the better move
and the coach's name filled in. No language model; the sentences are in data/coach.json."""

import json
from functools import cache
from typing import Any

from service import grading

PIECES = ("king", "queen", "rook", "bishop", "knight", "pawn")
PUNCTUATION = frozenset(" '\u2019.-")  # the typographic apostrophe too
MAX_NAME = 16


@cache
def sentences() -> dict[str, Any]:
    data: dict[str, Any] = json.loads((grading.DATA / "coach.json").read_text())
    return data


def name_problem(name: str) -> str | None:
    """Why `name` cannot be a coach's name, or None: 1 to 16 letters, digits, spaces, ' . -."""
    if not 1 <= len(name) <= MAX_NAME:
        return f"name: 1 to {MAX_NAME} characters"
    if not name[0].isalnum() or name != name.strip():
        return "name: starts with a letter or digit, no spaces at either end"
    if not all(c.isalnum() or c in PUNCTUATION for c in name):
        return "name: letters, digits, spaces, apostrophes, dots and hyphens only"
    return None


def move_label(start_fen: str, ply: dict[str, Any], san: str) -> str:
    """'19… Nxe4' for a ply of a game from `start_fen` (ply 1 is the side to move's first move)."""
    fields = start_fen.split()
    first_black = fields[1] == "b"
    index = ply["ply"] - 1 + (1 if first_black else 0)
    number = int(fields[5]) + index // 2
    return f"{number}{'.' if ply['color'] == 'w' else '…'} {san}"


def lines(review: dict[str, Any], name: str, piece: str, side: str | None) -> dict[str, Any]:
    """The intro and one line per key moment, in game order. A class met again in the same voice
    takes the next sentence, starting from one picked by the game, so none comes twice in a row."""
    text = sentences()
    by_ply = {p["ply"]: p for p in review["plies"]}
    seed = int(review["key"][:8], 16)
    used: dict[tuple[str, str], int] = {}
    out = []
    for at in review["summary"]["key_moments"]:
        ply = by_ply.get(at)
        if ply is None:
            continue
        mine = None if side is None else ply["color"] == side
        voice = "mine" if mine else "theirs"
        choices: list[str] = text[voice][ply["class"]]
        turn = used.get((voice, ply["class"]), 0)
        used[(voice, ply["class"])] = turn + 1
        who = "Your opponent" if mine is False else ("White" if ply["color"] == "w" else "Black")
        sentence = (
            choices[(seed + turn) % len(choices)]
            .replace("{move}", move_label(review["start_fen"], ply, ply["san"]))
            .replace("{best}", move_label(review["start_fen"], ply, ply["best"]["san"]))
            .replace("{who}", who)
            .replace("{name}", name)  # last: a name holds no braces, but nothing is read after it
        )
        out.append({"ply": at, "class": ply["class"], "mine": mine, "text": sentence})
    return {
        "name": name,
        "piece": piece,
        "intro": text["intro"][piece].replace("{name}", name),
        "lines": out,
    }
