package position_test

import (
	"errors"
	"testing"

	"github.com/aminammar1/royale-gambit-ultimate/services/analysis/internal/position"
)

const start960 = "bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w GCgc - 0 1"

func TestChess960StartKeepsItsCastling(t *testing.T) {
	p, err := position.Resolve960(start960, nil)
	if err != nil {
		t.Fatal(err)
	}
	if p.FEN != start960 || p.StartFEN != start960 || !p.Chess960 || len(p.Moves) != 0 || p.History != "-" ||
		p.SideToMove != 'w' || p.Terminal || p.EPD != "bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w GCgc -" {
		t.Fatalf("%+v", p)
	}
}

func TestChess960KQkqMeansTheOutermostRooks(t *testing.T) {
	p, err := position.Resolve960("bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w KQkq - 0 1", nil)
	if err != nil || p.FEN != start960 {
		t.Fatalf("%v %q", err, p.FEN)
	}
}

func TestChess960RightsWithoutTheirRookAreDropped(t *testing.T) {
	// The g1 rook has moved to f1: G is gone; a right on a file with no rook (A) too.
	p, err := position.Resolve960("bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQRBN w GCAgc - 0 1", nil)
	if err != nil || p.FEN != "bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQRBN w Cgc - 0 1" {
		t.Fatalf("%v %q", err, p.FEN)
	}
}

func TestChess960WithoutRightsHasTheStandardEPD(t *testing.T) {
	fen := "r1k4r/8/8/8/8/8/8/R1K4R w - - 0 1"
	p, err := position.Resolve960(fen, nil)
	if err != nil {
		t.Fatal(err)
	}
	std, err := position.Resolve(fen, nil)
	if err != nil || p.EPD != std.EPD {
		t.Fatalf("%v %q vs %q", err, p.EPD, std.EPD)
	}
}

func TestChess960BoardsAreCheckedAsAnyOther(t *testing.T) {
	for _, fen := range []string{
		"bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKKBRN w - - 0 1", // two white kings
		"bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w GCgc - 0",
		"not a fen at all w - - 0 1",
	} {
		if _, err := position.Resolve960(fen, nil); !errors.Is(err, position.ErrInvalid) {
			t.Errorf("%q: %v", fen, err)
		}
	}
}

// Castling is the only legal move: not checkmate nor stalemate, the engine answers.
func TestChess960CastlingAsTheOnlyMoveIsNotTerminal(t *testing.T) {
	// White king g1, rook h1 (right H): f1 and f2 are covered by the f8 rook, g2 by the h3 pawn,
	// the h2 pawn is blocked. Castling (the rook to f1, the king stays) is the only move.
	p, err := position.Resolve960("4kr2/8/8/8/8/7p/7P/6KR w H - 0 1", nil)
	if err != nil {
		t.Fatal(err)
	}
	if p.Terminal {
		t.Fatalf("castling right left, yet terminal: %+v", p)
	}
}

func TestChess960MovesAreReplayedForRepetition(t *testing.T) {
	// Knights out and back: the start position again, so the engine must see the history.
	p, err := position.Resolve960(start960, []string{"b1c3", "b8c6", "c3b1", "c6b8"})
	if err != nil {
		t.Fatal(err)
	}
	if p.StartFEN != start960 || len(p.Moves) != 4 || p.History == "-" || p.Halfmove != 4 ||
		p.EPD != "bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w GCgc -" {
		t.Fatalf("%+v", p)
	}
}

func TestChess960KingAndRookMovesEndTheirRights(t *testing.T) {
	// White's king moves: both its rights go; Black's h8 rook moves: its right goes.
	p, err := position.Resolve960("1k5r/8/8/8/8/8/8/RK5R w AHh - 0 1", []string{"b1c1", "h8h7"})
	if err != nil || p.FEN != "1k6/7r/8/8/8/8/8/R1K4R w - - 2 2" {
		t.Fatalf("%v %q", err, p.FEN)
	}
	// White's h1 rook moves: only that right goes.
	p, err = position.Resolve960("1k5r/8/8/8/8/8/8/RK5R w AH - 0 1", []string{"h1h2"})
	if err != nil || p.EPD != "1k5r/8/8/8/8/8/7R/RK6 b A -" {
		t.Fatalf("%v %q", err, p.EPD)
	}
}

func TestChess960CastlingInTheMovesIsRefused(t *testing.T) {
	// The king onto its own rook: castling, which is sent as the position after it.
	if _, err := position.Resolve960("4kr2/8/8/8/8/7p/7P/6KR w H - 0 1", []string{"g1h1"}); !errors.Is(err, position.ErrInvalid) {
		t.Fatalf("castling in the moves: %v", err)
	}
}
