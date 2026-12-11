"""The review math against the golden files in contracts/fixtures/review (docs/ENGINE.md)."""

import json
from pathlib import Path
from typing import Any

import chess
import pytest

from service import grading
from service.grading import Line, Params

# `make check-svc` mounts contracts/ at /contracts; a run from the repository finds it above.
CONTRACTS = Path("/contracts")
if not CONTRACTS.is_dir():
    CONTRACTS = Path(__file__).resolve().parents[3] / "contracts"
FIXTURES = CONTRACTS / "fixtures" / "review"
DEFAULT = Params(a=103.1668100711649, b=0.04354415386753951, c=-2.166924740191411, w=0.5)


def load(name: str) -> Any:
    return json.loads((FIXTURES / name).read_text())


def positions(case: dict[str, Any]) -> list[list[Line]]:
    return [[Line(ln["score"], ln["pv"]) for ln in p["lines"]] for p in case["positions"]]


@pytest.mark.parametrize("game", load("accuracy-parity.json")["games"], ids=lambda g: g["id"])
def test_accuracy_parity(game: dict[str, Any]) -> None:
    cps = [load("accuracy-parity.json")["initial_cp"]]
    for e in game["evals"]:
        if "cp" in e:
            cps.append(e["cp"])
        elif e["mate"] == 0:  # the side to move is mated: after White's move, Black
            cps.append(1000 if len(cps) % 2 == 1 else -1000)
        else:
            cps.append(1000 if e["mate"] > 0 else -1000)
    wps = [grading.win_pct(cp) for cp in cps]
    white, black = grading.side_accuracies(wps, white_first=True, params=DEFAULT)
    assert white is not None and black is not None
    assert (round(white), round(black)) == (game["accuracy"]["white"], game["accuracy"]["black"])


@pytest.mark.parametrize("case", load("cases.json")["cases"], ids=lambda c: c["name"])
def test_cases(case: dict[str, Any]) -> None:
    plies = grading.grade(case["start_fen"], case["moves"], positions(case), DEFAULT)
    expect = case["expect"]
    assert [p.cls for p in plies] == expect["classes"]
    assert [p.san for p in plies] == case["sans"]
    assert [p.accuracy for p in plies] == pytest.approx(expect["accuracy"], abs=0.01)
    summary = grading.summarize(case["start_fen"], plies, positions(case), DEFAULT, None)
    for side, got in (("white", summary.white.accuracy), ("black", summary.black.accuracy)):
        assert got == (None if expect[side] is None else pytest.approx(expect[side], abs=0.01))
    assert summary.key_moments == expect["key_moments"]


def test_live_prefix_grades_known_moves_only() -> None:
    case = next(c for c in load("cases.json")["cases"] if c["name"] == "book-guard-and-miss")
    known = positions(case)[:4]  # the engine has done 4 positions of 9
    plies = grading.grade(case["start_fen"], case["moves"], known, DEFAULT)
    assert [p.cls for p in plies] == case["expect"]["classes"][:3]


def test_a_draw_by_rule_is_scored_zero() -> None:
    # White, a queen up, repeats the position a third time: the engine still says +9.
    fen = "rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    moves = "g1f3 b8c6 f3g1 c6b8 g1f3 b8c6 f3g1 c6b8 g1f3".split()
    # The engine's choice is the game's move, except before the repetition: e2e4 there.
    up = [Line({"cp": 900}, [m]) for m in [*moves[:-1], "e2e4", "c6b8"]]
    known = [[ln] for ln in up]
    plies = grading.grade(fen, moves, known, DEFAULT, drawn=True)
    assert plies[-1].cls == "blunder"  # +9 thrown into a draw
    assert plies[-1].eval_after == {"cp": 0}
    assert [p.cls for p in plies[:-1]] == ["best"] * 8
    # Not claimed (the game went on, or was won): the engine's score stands.
    assert grading.grade(fen, moves, known, DEFAULT)[-1].cls == "best"
    drawn = grading.summarize(fen, plies, known, DEFAULT, None, drawn_at=len(moves))
    kept = grading.summarize(fen, plies, known, DEFAULT, None)
    assert drawn.white.accuracy is not None and kept.white.accuracy is not None
    assert drawn.white.accuracy < kept.white.accuracy


def test_bare_kings_are_a_draw_whatever_the_engine_says() -> None:
    board = chess.Board("8/8/4k3/8/8/4K3/8/8 w - - 0 1")
    assert grading.position_score([Line({"cp": 300}, [])], board) == {"cp": 0}


@pytest.mark.parametrize("game", load("keys.json")["keys"], ids=lambda k: k["name"])
def test_keys(game: dict[str, Any]) -> None:
    assert grading.game_key(game["start_fen"], game["moves"]) == game["key"]


def test_game_rating() -> None:
    rating = {"r0": 20.0, "r1": 1.0, "r2": 4.0}
    assert grading.game_rating(80.0, 70.0, 1500, rating) == 1550  # 1500 + 20 + 40 = 1560 → 1550
    assert grading.game_rating(60.0, 90.0, 1500, rating) == 1400  # 1500 + 20 - 120 = 1400
    assert grading.game_rating(100.0, 0.0, 3000, rating) == 3200  # kept to 100..3200
    assert grading.game_rating(80.0, 70.0, None, rating) is None  # no opponent's rating, none
    assert grading.game_rating(80.0, None, 1500, rating) is None
    assert grading.game_rating(80.0, 70.0, 1500, None) is None


def test_phase() -> None:
    board = chess.Board()
    assert grading.phase(board) == "opening"
    board.set_fen("r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 11")
    assert grading.phase(board) == "middlegame"  # past move 10
    board.set_fen("4k3/8/8/8/8/8/8/R2QK1NR w - - 0 5")  # 4 pieces: an endgame however early
    assert grading.phase(board) == "endgame"
    board.set_fen("r3k2r/8/8/8/8/8/8/R2QKBNR w - - 0 6")  # 7 pieces, at most 10: middlegame
    assert grading.phase(board) == "middlegame"


def test_opening_and_phases_in_the_summary() -> None:
    fen = chess.STARTING_FEN
    moves = ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5"]
    known = [[grading.Line({"cp": 30}, ["e2e4"])] for _ in range(len(moves) + 1)]
    plies = grading.grade(fen, moves, known, DEFAULT)
    assert {p.phase for p in plies} == {"opening"}
    summary = grading.summarize(fen, plies, known, DEFAULT, None, elos=(1500, 1600))
    assert summary.opening is not None and summary.opening["name"].startswith("Ruy Lopez")
    assert summary.white.phases["opening"] == 100.0 and summary.white.phases["endgame"] is None


def test_data_copies_match_contracts() -> None:
    data = Path(grading.__file__).parent / "data"
    for tsv in sorted((CONTRACTS / "fixtures" / "openings").glob("*.tsv")):
        assert (data / "openings" / tsv.name).read_bytes() == tsv.read_bytes(), tsv.name
    assert (data / "calibration.json").read_bytes() == (FIXTURES / "calibration.json").read_bytes()


def test_move_accuracy_follows_the_movers_rating() -> None:
    # The same 20-point loss on the fit-v3 curve (hand-computed; grading.test.ts checks the same).
    p = Params(a=90.0, b=0.09, c=16.0, w=0.2, b_slope=0.2, c_slope=0.3)
    got = [grading.move_accuracy(60, 40, p, r) for r in (None, 1500, 2500, 500)]
    assert got == pytest.approx([30.8769, 30.8769, 31.1793, 32.5235], abs=1e-4)
    assert grading.move_accuracy(40, 60, p, 500) == 100.0
