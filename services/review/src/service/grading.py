"""The review math (docs/ENGINE.md, Review): win%, each move's class and accuracy, each side's
accuracy and game rating, the key moments. Pure: no I/O but reading the package's data files.

Positions come with the engine's lines, White's view, the first line first; no lines when the side
to move is mated or stalemated. Grading a prefix of the positions grades the moves it covers, which
is how a review fills in while the engine works.
"""

import hashlib
import io
import json
import math
import statistics
from collections import Counter
from dataclasses import dataclass, field
from functools import cache
from pathlib import Path

import chess
import chess.pgn

DATA = Path(__file__).parent / "data"
CEILING = 1000
CLASSES = (
    "brilliant", "great", "best", "excellent", "good", "book", "forced",
    "inaccuracy", "mistake", "miss", "blunder",
)  # fmt: skip
KEY = frozenset({"brilliant", "great", "miss", "mistake", "blunder"})
# How bad a class is, for "the worse of" two.
SEVERITY = {"best": 0, "excellent": 1, "good": 2, "inaccuracy": 3, "mistake": 4, "blunder": 5}
VALUES = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9}
PHASES = ("opening", "middlegame", "endgame")

type Score = dict[str, int]


@dataclass(frozen=True)
class Line:
    score: Score
    pv: list[str]


@dataclass(frozen=True)
class Params:
    a: float
    b: float
    c: float
    w: float
    # How b and c move with the mover's rating, per 1000 points from 1500 (method fit-v3):
    # 0 for both is one curve for every player.
    b_slope: float = 0.0
    c_slope: float = 0.0


@dataclass(frozen=True)
class Calibration:
    method: str
    depth: int
    multipv: int
    accuracy: Params
    rating: dict[str, float] | None


@dataclass(frozen=True)
class Ply:
    ply: int
    color: str
    san: str
    uci: str
    cls: str
    phase: str
    eval_before: Score
    eval_after: Score
    wp_before: float
    wp_after: float
    accuracy: float
    best_uci: str
    best_san: str
    best_score: Score


@dataclass
class Side:
    accuracy: float | None = None
    game_rating: int | None = None
    counts: dict[str, int] = field(default_factory=dict)
    phases: dict[str, float | None] = field(default_factory=lambda: dict.fromkeys(PHASES))


@dataclass
class Summary:
    white: Side
    black: Side
    key_moments: list[int]
    opening: dict[str, str] | None = None


@cache
def calibration() -> Calibration:
    raw = json.loads((DATA / "calibration.json").read_text())
    return Calibration(
        method=raw["method"],
        depth=raw["depth"],
        multipv=raw["multipv"],
        accuracy=Params(**raw["accuracy"]),
        rating=raw["rating"],
    )


@cache
def openings() -> dict[str, dict[str, str] | None]:
    """Every position of the chess-openings table (contracts/fixtures/openings), by EPD:
    the opening whose line ends there, or None for a position only passed through."""
    named: dict[str, dict[str, str] | None] = {}
    for tsv in sorted((DATA / "openings").glob("*.tsv")):
        for row in tsv.read_text().splitlines()[1:]:
            eco, name, pgn = row.split("\t")[:3]
            line = chess.pgn.read_game(io.StringIO(pgn))
            if line is None:
                continue
            board = line.board()
            for move in line.mainline_moves():
                board.push(move)
                named.setdefault(board.epd(), None)
            named[board.epd()] = {"eco": eco, "name": name}
    return named


def opening_of(start_fen: str, moves: list[str]) -> dict[str, str] | None:
    """The opening of the deepest named position the game reaches in its first 40 moves."""
    table, board, found = openings(), chess.Board(start_fen), None
    for uci in moves[:80]:
        board.push(chess.Move.from_uci(uci))
        found = table.get(board.epd()) or found
    return found


def phase(board: chess.Board) -> str:
    """The game's phase before a move (docs/ENGINE.md): the endgame once 6 or fewer queens,
    rooks, bishops and knights are left; the opening for the first 10 moves while more than 10
    are; the middlegame between."""
    pieces = sum(
        len(board.pieces(kind, color))
        for kind in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN)
        for color in chess.COLORS
    )
    if pieces <= 6:
        return "endgame"
    return "opening" if board.fullmove_number <= 10 and pieces > 10 else "middlegame"


def game_key(start_fen: str, moves: list[str]) -> str:
    return hashlib.sha256(f"{start_fen} {' '.join(moves)}".encode()).hexdigest()


def win_pct(cp: int) -> float:
    """The win% for a White-view centipawn score, kept to ±1000."""
    cp = max(-CEILING, min(CEILING, cp))
    return 50 + 50 * (2 / (1 + math.exp(-0.00368208 * cp)) - 1)


def score_cp(score: Score) -> int:
    if "cp" in score:
        return max(-CEILING, min(CEILING, score["cp"]))
    return CEILING if score["mate"] > 0 else -CEILING


def position_score(lines: list[Line], board: chess.Board, claimed: bool = False) -> Score:
    """The position's White-view score: the end of the game when it is over, else the first
    line. A draw by rule is 0 whatever the engine says (it does not see repetitions at the
    root); a threefold or fifty-move draw counts only where it was claimed: `claimed`."""
    if board.is_checkmate():
        return {"cp": -CEILING if board.turn == chess.WHITE else CEILING}
    if (
        board.is_stalemate()
        or board.is_insufficient_material()
        or board.is_fivefold_repetition()
        or board.is_seventyfive_moves()
        or (claimed and board.can_claim_draw())
    ):
        return {"cp": 0}
    return lines[0].score if lines else {"cp": 0}


def move_accuracy(before: float, after: float, p: Params, rating: int | None = None) -> float:
    """A move's accuracy from the mover's win% before and after it. With the mover's rating, the
    curve is the rating's (docs/review/game-review-method.md §4.1); without it, the 1500 one."""
    if after >= before:
        return 100.0
    b, c = p.b, p.c
    if rating is not None:
        step = (rating - 1500) / 1000
        b *= max(0.2, 1 + p.b_slope * step)
        c *= max(0.0, 1 + p.c_slope * step)
    return max(0.0, min(100.0, p.a * math.exp(-b * (before - after)) + c))


def side_accuracies(
    wps: list[float],
    white_first: bool,
    params: Params,
    ratings: tuple[int | None, int | None] = (None, None),
) -> tuple[float | None, float | None]:
    """Each side's game accuracy from the White-view win% of every position, the start included.
    `ratings`: White's and Black's, for the move-accuracy curve."""
    if len(wps) < 2:
        return None, None
    size = max(2, min(8, (len(wps) - 1) // 10))
    windows = [wps[:size]] * (min(size, len(wps)) - 2)
    windows += [wps[i : i + size] for i in range(len(wps) - size + 1)] or [wps]
    weights = [max(0.5, min(12.0, statistics.pstdev(w))) for w in windows]
    out: list[float | None] = []
    for white, rating in ((True, ratings[0]), (False, ratings[1])):
        accs: list[tuple[float, float]] = []
        for i in range(len(wps) - 1):
            if ((i % 2 == 0) == white_first) != white:
                continue
            before, after = (wps[i], wps[i + 1]) if white else (100 - wps[i], 100 - wps[i + 1])
            accs.append((move_accuracy(before, after, params, rating), weights[i]))
        if not accs:
            out.append(None)
            continue
        weighted = sum(a * w for a, w in accs) / sum(w for _, w in accs)
        harmonic = len(accs) / sum(1 / max(1.0, a) for a, _ in accs)
        out.append(params.w * weighted + (1 - params.w) * harmonic)
    return out[0], out[1]


def game_rating(
    accuracy: float | None,
    opponent_accuracy: float | None,
    opponent_rating: int | None,
    rating: dict[str, float] | None,
) -> int | None:
    """How strongly a side played, as a rating (docs/ENGINE.md): the opponent's rating, moved
    by the gap between the two accuracies. Accuracy alone says little of strength (a stronger
    opponent makes the game harder), so without the opponent's rating there is none."""
    if accuracy is None or opponent_accuracy is None or opponent_rating is None or rating is None:
        return None
    value = (
        rating["r0"]
        + rating["r1"] * opponent_rating
        + rating["r2"] * (accuracy - opponent_accuracy)
    )
    return int(max(100, min(3200, round(value / 50) * 50)))


def _balance(board: chess.Board, color: chess.Color) -> int:
    total = 0
    for piece, value in VALUES.items():
        total += value * (len(board.pieces(piece, color)) - len(board.pieces(piece, not color)))
    return total


def _sacrifice(board: chess.Board, move: chess.Move, reply: list[str]) -> bool:
    """The moved piece is taken at once in the engine's line, and the mover is 2 or more down
    for the next 4 moves of it: a sacrifice accepted."""
    if board.piece_type_at(move.from_square) in (chess.PAWN, chess.KING) or move.promotion:
        return False
    if not reply or chess.Move.from_uci(reply[0]).to_square != move.to_square:
        return False
    color, start = board.turn, _balance(board, board.turn)
    line = board.copy(stack=False)
    line.push(move)
    lowest = _balance(line, color)
    for uci in reply[:4]:
        nxt = chess.Move.from_uci(uci)
        if nxt not in line.legal_moves:
            break
        line.push(nxt)
        lowest = min(lowest, _balance(line, color))
    return lowest <= start - 2 and _balance(line, color) <= start - 2


def _hanging(board: chess.Board, color: chess.Color) -> dict[chess.Square, int]:
    """`color`'s pieces (no pawns, no king) that the other side, to move, can take with a cheaper
    piece or for nothing: the square and the piece's value."""
    out: dict[chess.Square, int] = {}
    for m in board.generate_legal_captures():
        piece = board.piece_at(m.to_square)
        if piece is None or piece.color != color or piece.piece_type not in VALUES:
            continue
        value = VALUES[piece.piece_type]
        taker = VALUES.get(board.piece_type_at(m.from_square) or chess.KING, 100)
        if value > 1 and (taker < value or not board.is_attacked_by(color, m.to_square)):
            out[m.to_square] = value
    return out


def _left_to_take(board: chess.Board, move: chess.Move) -> int:
    """What the move leaves to be taken, less what it took: the most valuable piece that hangs
    after it and did not before (the moved piece counts as new). A sacrifice the opponent should
    decline shows here, where the engine's line, which declines it, never gives it up."""
    color = board.turn
    before = board.copy(stack=False)
    before.push(chess.Move.null())  # the same position with the opponent to move
    was = _hanging(before, color) if not board.is_check() else {}
    after = board.copy(stack=False)
    after.push(move)
    new = [v for sq, v in _hanging(after, color).items() if sq == move.to_square or sq not in was]
    taken = (
        1
        if board.is_en_passant(move)
        else VALUES.get(board.piece_type_at(move.to_square) or chess.KING, 0)
    )
    return max(new, default=0) - taken


def _band(loss: float) -> str:
    if loss <= 2:
        return "excellent"
    if loss <= 5:
        return "good"
    if loss < 10:
        return "inaccuracy"
    return "mistake" if loss < 20 else "blunder"


def _worse(a: str, b: str) -> str:
    return a if SEVERITY[a] >= SEVERITY[b] else b


def _mate_class(before: Score, after: Score, mated: bool, mover_white: bool) -> str | None:
    """The mate advice on the mover's side: a mate lost, or a mate against created from a score.
    `mated`: the move gave mate (the mate kept)."""
    sign = 1 if mover_white else -1
    mate_before, mate_after = before.get("mate"), after.get("mate")
    if mate_before is not None and mate_before * sign > 0:
        if mated or (mate_after is not None and mate_after * sign > 0):
            return None
        cp = after["cp"] * sign if "cp" in after else 0
        return "inaccuracy" if cp > 999 else "mistake" if cp > 700 else "blunder"
    if "cp" in before and mate_after is not None and mate_after * sign < 0:
        cp = before["cp"] * sign
        return "inaccuracy" if cp < -999 else "mistake" if cp < -700 else "blunder"
    return None


def grade(
    start_fen: str,
    moves: list[str],
    positions: list[list[Line]],
    params: Params,
    drawn: bool = False,
    elos: tuple[int | None, int | None] = (None, None),
) -> list[Ply]:
    """Every move whose positions before and after are both known, in order. `drawn`: the game
    ended in a draw, so a draw by claim at its last position counts. `elos`: White's and Black's
    ratings, for each move's accuracy."""
    board = chess.Board(start_fen)
    table = openings()
    plies: list[Ply] = []
    in_book = True
    prev: chess.Move | None = None
    prev_capture = False
    for i in range(min(len(moves), len(positions) - 1)):
        mover_white = board.turn == chess.WHITE
        move = chess.Move.from_uci(moves[i])
        san = board.san(move)
        before_lines = positions[i]
        legal = board.legal_moves.count()
        capture = board.is_capture(move)
        recapture = prev is not None and prev_capture and move.to_square == prev.to_square
        after = board.copy()  # with its moves: repetitions need them
        after.push(move)
        before_score = position_score(before_lines, board)
        after_score = position_score(positions[i + 1], after, drawn and i + 1 == len(moves))

        def mover(score: Score, white: bool = mover_white) -> float:
            wp = win_pct(score_cp(score))
            return wp if white else 100 - wp

        wp_before, wp_after = mover(before_score), mover(after_score)
        wp_second = mover(before_lines[1].score) if len(before_lines) > 1 else None
        loss = max(0.0, wp_before - wp_after)
        top = before_lines[0].pv[0] if before_lines and before_lines[0].pv else moves[i]
        best_move = chess.Move.from_uci(top)

        if legal == 1:
            cls = "forced"
        elif in_book and after.epd() in table and loss < 10:
            cls = "book"
        elif best_move == move or loss <= 0:
            cls = "best"
        else:
            cls = _band(loss)
            if mate := _mate_class(before_score, after_score, after.is_checkmate(), mover_white):
                cls = _worse(cls, mate)
            if (
                loss >= 10
                and plies
                and plies[-1].cls in ("mistake", "blunder", "miss")
                and not (cls == "blunder" and wp_after < 50)
            ):
                cls = "miss"
        if cls in ("best", "excellent") and wp_second is not None:
            reply = positions[i + 1][0].pv if positions[i + 1] else []
            # A piece left to be taken counts only for the engine's own move, a plain one (no
            # king, castling or promotion), in a game still to be decided.
            left = (
                cls == "best"
                and wp_before < 80
                and 55 <= wp_after
                and move.promotion is None
                and board.piece_type_at(move.from_square) != chess.KING
                and _left_to_take(board, move) >= 2
            )
            sacrifice = left or _sacrifice(board, move, reply)
            if wp_after >= 50 and wp_second < 90 and sacrifice:
                cls = "brilliant"
            elif (
                wp_before - wp_second >= 10 and wp_second <= 50 and wp_after >= 30 and not recapture
            ):
                cls = "great"
        in_book = in_book and cls == "book"

        plies.append(
            Ply(
                ply=i + 1,
                color="w" if mover_white else "b",
                san=san,
                uci=move.uci(),
                cls=cls,
                phase=phase(board),
                eval_before=before_score,
                eval_after=after_score,
                wp_before=round(wp_before, 2),
                wp_after=round(wp_after, 2),
                accuracy=round(
                    move_accuracy(wp_before, wp_after, params, elos[0 if mover_white else 1]), 2
                ),
                best_uci=best_move.uci(),
                best_san=board.san(best_move) if best_move in board.legal_moves else san,
                best_score=before_score,
            )
        )
        prev, prev_capture = move, capture
        board = after
    return plies


def summarize(
    start_fen: str,
    plies: list[Ply],
    positions: list[list[Line]],
    params: Params,
    rating: dict[str, float] | None,
    drawn_at: int | None = None,
    elos: tuple[int | None, int | None] = (None, None),
    moves: list[str] | None = None,
) -> Summary:
    """`drawn_at`: the game's last position, when the game ended in a draw (see `grade`).
    `elos`: White's and Black's ratings, from the PGN. `moves`: the whole game, for its opening
    (the graded plies' when left out)."""
    board = chess.Board(start_fen)
    wps = []
    for i in range(len(plies) + 1):
        wps.append(win_pct(score_cp(position_score(positions[i], board, i == drawn_at))))
        if i < len(plies):
            board.push(chess.Move.from_uci(plies[i].uci))
    white_acc, black_acc = side_accuracies(wps, chess.Board(start_fen).turn, params, elos)
    sides = []
    for color, acc, other, other_elo in (
        ("w", white_acc, black_acc, elos[1]),
        ("b", black_acc, white_acc, elos[0]),
    ):
        own = [p for p in plies if p.color == color]
        counts = Counter(p.cls for p in own)
        phases: dict[str, float | None] = {}
        for name in PHASES:
            accs = [p.accuracy for p in own if p.phase == name]
            phases[name] = round(statistics.fmean(accs), 1) if accs else None
        sides.append(
            Side(
                acc,
                game_rating(acc, other, other_elo, rating),
                {c: counts[c] for c in CLASSES},
                phases,
            )
        )
    opening = opening_of(start_fen, moves if moves is not None else [p.uci for p in plies])
    return Summary(sides[0], sides[1], [p.ply for p in plies if p.cls in KEY], opening)
