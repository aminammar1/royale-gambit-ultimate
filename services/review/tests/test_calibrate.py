"""The calibration's fit recovers constants it was given (synthetic games, no network)."""

import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import calibrate

from service import grading


def synthetic(params: grading.Params, n: int) -> list[calibrate.Sample]:
    rng = random.Random(1)  # noqa: S311  # repeatable test data
    out = []
    for _ in range(n):
        wps, wp = [55.0], 55.0
        for _ in range(60):
            wp = max(1.0, min(99.0, wp + rng.gauss(0, 6)))
            wps.append(wp)
        s: calibrate.Sample = {"wps": wps, "white_first": True, "moves": [30, 30]}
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
