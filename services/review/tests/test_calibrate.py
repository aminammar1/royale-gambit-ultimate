"""The calibration's fit recovers constants it was given (synthetic games, no network)."""

import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import calibrate
import numpy as np

from service import grading


def synthetic(params: grading.Params, n: int) -> list[calibrate.Sample]:
    rng = random.Random(1)  # noqa: S311  # repeatable test data
    out: list[calibrate.Sample] = []
    for _ in range(n):
        wps, wp = [55.0], 55.0
        for _ in range(60):
            wp = max(1.0, min(99.0, wp + rng.gauss(0, 6)))
            wps.append(wp)
        s: calibrate.Sample = {
            "wps": wps,
            "white_first": True,
            "moves": [30, 30],
            "account": f"p{len(out) % 4}",
        }
        white, black = grading.side_accuracies(wps, True, params)
        assert white is not None and black is not None
        s.update(white_acc=white, black_acc=black)
        # Each side's rating is the other's moved 4 points a point of accuracy gap.
        black_rating = rng.randrange(800, 2400)
        s.update(white_rating=round(black_rating + 4 * (white - black)), black_rating=black_rating)
        out.append(s)
    return out


def test_fit_recovers_known_constants() -> None:
    truth = grading.Params(a=110.0, b=0.06, c=-5.0, w=0.3)
    samples = synthetic(truth, 40)
    found = calibrate.fit_accuracy(samples)
    rating = calibrate.fit_rating(samples, found)
    acc_mae, rating_mae = calibrate.errors(samples, found, rating)
    assert acc_mae < 0.1
    assert abs(rating["r1"] - 1) < 0.01 and abs(rating["r2"] - 4) < 0.1 and rating_mae < 30


def test_bands_weigh_the_same_and_each_player_is_left_out() -> None:
    assert [calibrate.band(r) for r in (500, 800, 1999, 2800, 3300)] == [
        "under 800",
        "800-1199",
        "1600-1999",
        "2800+",
        "2800+",
    ]
    w = calibrate.weights_of(["a", "a", "a", "b"])
    assert abs(w[0] * 3 - w[3]) < 1e-9 and abs(w.mean() - 1) < 1e-9
    truth = grading.Params(a=110.0, b=0.06, c=-5.0, w=0.3)
    checked = calibrate.cross_validate(synthetic(truth, 24))
    assert checked["players"] == 4 and checked["accuracy_mae"] < 0.5
    assert sum(b["sides"] for b in checked["bands"].values()) == 48


def test_a_shared_game_is_left_out_whenever_either_player_is() -> None:
    shared = {"account": "p0", "accounts": ["p0", "p1"]}
    own, other = {"account": "p1", "accounts": ["p1"]}, {"account": "p2"}
    assert calibrate.held_out([shared, own, other], "p1") == ([other], [own])
    assert calibrate.held_out([shared, own, other], "p0") == ([own, other], [shared])


def test_a_side_that_never_moved_is_not_fitted() -> None:
    s: calibrate.Sample = {
        "wps": [50.0, 40.0],
        "white_first": True,
        "moves": [1, 0],
        "white_acc": 60.0,
        "black_acc": 90.0,
        "white_rating": 1500,
        "black_rating": 2500,
    }
    found = calibrate.residuals(np.array([100.0, 0.05, 0.0, 0.5]), [s])
    assert len(found) == len(calibrate.side_bands([s])) == 1
