"""The coach's lines: the sentences file, the names it accepts, and how a sentence is picked."""

import itertools
import re
from typing import Any

import pytest

from service import coach

CLASSES = [
    "brilliant",
    "great",
    "best",
    "excellent",
    "good",
    "book",
    "forced",
    "inaccuracy",
    "mistake",
    "miss",
    "blunder",
]
START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"


def ply(n: int, color: str, cls: str, san: str = "Nxe5", best: str = "Nf6") -> dict[str, Any]:
    return {"ply": n, "color": color, "class": cls, "san": san, "best": {"san": best}}


def review(plies: list[dict[str, Any]], start: str = START) -> dict[str, Any]:
    return {
        "key": "0" * 64,
        "start_fen": start,
        "plies": plies,
        "summary": {"key_moments": [p["ply"] for p in plies]},
    }


def test_every_class_and_voice_has_three_sentences() -> None:
    text = coach.sentences()
    for voice in ("mine", "theirs"):
        assert sorted(text[voice]) == sorted(CLASSES)
        for cls in CLASSES:
            assert len(set(text[voice][cls])) >= 3, (voice, cls)
            for sentence in text[voice][cls]:
                # Only the known blanks; the other side's sentences name it.
                assert set(re.findall(r"\{(\w+)\}", sentence)) <= {"move", "best", "name", "who"}, (
                    sentence
                )
                assert ("{who}" in sentence) == (voice == "theirs"), sentence
    assert sorted(text["intro"]) == sorted(coach.PIECES)


@pytest.mark.parametrize("name", ["Monty", "Sir Hop", "O'Brien", "Zoë", "R2-D2", "a" * 16])
def test_names_accepted(name: str) -> None:
    assert coach.name_problem(name) is None


@pytest.mark.parametrize(
    "name", ["", " Monty", "Monty ", "-x", "{move}", "a<b>", "a" * 17, "x\x00"]
)
def test_names_refused(name: str) -> None:
    assert coach.name_problem(name) is not None


def test_move_labels_follow_the_start_position() -> None:
    assert coach.move_label(START, ply(1, "w", "best"), "e4") == "1. e4"
    assert coach.move_label(START, ply(6, "b", "best"), "Qxg2") == "3… Qxg2"
    black_first = "8/8/8/8/8/8/8/k6K b - - 0 40"
    assert coach.move_label(black_first, ply(1, "b", "best"), "Ka2") == "40… Ka2"
    assert coach.move_label(black_first, ply(2, "w", "best"), "Kh2") == "41. Kh2"


def test_lines_speak_to_the_player_and_name_the_opponent() -> None:
    told = coach.lines(
        review([ply(7, "w", "blunder"), ply(8, "b", "great", san="Qg5")]), "Kit", "knight", "w"
    )
    assert told["intro"] == "Hi, I'm Kit! Ready to hop through the big moments?"
    mine, theirs = told["lines"]
    assert mine["mine"] is True and "4. Nxe5" in mine["text"] and "4. Nf6" in mine["text"]
    assert (
        theirs["mine"] is False
        and theirs["text"].startswith("Your opponent")
        and "4… Qg5" in theirs["text"]
    )
    neutral = coach.lines(review([ply(8, "b", "great")]), "Kit", "knight", None)["lines"][0]
    assert neutral["mine"] is None and neutral["text"].startswith("Black")
    assert not any("{" in x["text"] for x in told["lines"] + [neutral])


def test_a_class_twice_in_a_row_never_repeats_its_sentence() -> None:
    plies = [ply(n, "w", "blunder") for n in range(1, 12, 2)]
    texts = [x["text"] for x in coach.lines(review(plies), "Pip", "pawn", "w")["lines"]]
    assert all(a != b for a, b in itertools.pairwise(texts))


def test_moments_not_graded_yet_are_left_out() -> None:
    r = review([ply(1, "w", "blunder")])
    r["summary"]["key_moments"] = [1, 3]
    assert [x["ply"] for x in coach.lines(r, "Leo", "king", "w")["lines"]] == [1]
