// Package position checks a request's position before it reaches Stockfish, with a maintained
// chess library (ADR-03): the FEN must parse and be a position the engine can search, and every
// move must be legal. Stockfish trusts its input and can crash on a board without a king, so
// nothing unchecked is ever sent to it.
package position

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"

	"github.com/corentings/chess/v2"
)

// Position is a checked request position.
type Position struct {
	// StartFEN is the request's FEN, with castling rights that the board cannot support removed.
	StartFEN string
	// Moves are the request's UCI moves, all legal, played from StartFEN.
	Moves []string
	// FEN is the position after the moves; EPD is the same without the move clocks.
	FEN string
	EPD string
	// SideToMove is 'w' or 'b' in the final position.
	SideToMove byte
	// Halfmove is the final position's 50-move counter; Stockfish's evaluation depends on it.
	Halfmove int
	// History fingerprints the earlier positions the engine could repeat: those since the
	// last capture or pawn move among the request's moves. "-" when there are none. Equal
	// EPD, Halfmove and History mean the engine sees the same thing.
	History string
	// Terminal is true when the side to move has no legal move (checkmate or stalemate).
	Terminal bool
	// Chess960 is a Chess960 position (Resolve960): searched with UCI_Chess960 on.
	Chess960 bool
}

// ErrInvalid wraps every reason a position is refused; the message is safe to show.
var ErrInvalid = errors.New("invalid position")

func invalid(format string, a ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalid, fmt.Sprintf(format, a...))
}

// Resolve checks fen and plays moves on it.
func Resolve(fen string, moves []string) (Position, error) {
	fields := strings.Fields(fen)
	if len(fields) != 6 {
		return Position{}, invalid("a FEN has six fields, this one has %d", len(fields))
	}
	opt, err := chess.FEN(strings.Join(fields, " "))
	if err != nil {
		return Position{}, invalid("the FEN does not parse")
	}
	start := chess.NewGame(opt).Position()
	if err := searchable(start); err != nil {
		return Position{}, err
	}
	if err := clocks(fields[4], fields[5]); err != nil {
		return Position{}, err
	}
	fields[2] = castling(start.Board(), fields[2])
	fields[3] = enPassant(start.Board(), start.Turn(), fields[3])
	startFEN := strings.Join(fields, " ")

	opt, err = chess.FEN(startFEN)
	if err != nil {
		return Position{}, invalid("the FEN does not parse")
	}
	game := chess.NewGame(opt)
	for i, m := range moves {
		if err := game.PushNotationMove(m, chess.UCINotation{}, nil); err != nil {
			return Position{}, invalid("move %d (%s) is not legal in that position", i+1, m)
		}
	}
	final := game.Position()
	finalFEN := final.String()
	fields = strings.Fields(finalFEN)
	if fields[3] != "-" && !canTakeEnPassant(final) {
		fields[3] = "-" // the usual EPD convention: no square when no capture can use it
	}
	side := byte('w')
	if final.Turn() == chess.Black {
		side = 'b'
	}
	halfmove, _ := strconv.Atoi(fields[4])
	return Position{
		Halfmove:   halfmove,
		History:    history(game.Positions(), halfmove),
		StartFEN:   startFEN,
		Moves:      append([]string(nil), moves...),
		FEN:        finalFEN,
		EPD:        strings.Join(fields[:4], " "),
		SideToMove: side,
		Terminal:   len(final.ValidMoves()) == 0,
	}, nil
}

// history hashes the positions the final one may repeat: at most halfmove plies back (a
// capture or pawn move in between makes repeating impossible), oldest first.
func history(line []*chess.Position, halfmove int) string {
	if len(line) < 2 || halfmove == 0 {
		return "-"
	}
	from := max(0, len(line)-1-halfmove)
	h := sha256.New()
	for _, pos := range line[from : len(line)-1] {
		f := strings.Fields(pos.String())
		_, _ = io.WriteString(h, strings.Join(f[:4], " ")+"\n")
	}
	return hex.EncodeToString(h.Sum(nil))[:16]
}

func canTakeEnPassant(pos *chess.Position) bool {
	for _, m := range pos.ValidMoves() {
		if m.HasTag(chess.EnPassant) {
			return true
		}
	}
	return false
}

// searchable refuses boards Stockfish cannot search: not exactly one king a side, a pawn on
// the first or last rank, or the side that just moved left in check.
func searchable(pos *chess.Position) error {
	kings := map[chess.Color]chess.Square{}
	count := map[chess.Color]map[chess.PieceType]int{chess.White: {}, chess.Black: {}}
	for sq, p := range pos.Board().SquareMap() {
		count[p.Color()][p.Type()]++
		switch p.Type() {
		case chess.King:
			kings[p.Color()] = sq
		case chess.Pawn:
			if sq.Rank() == chess.Rank1 || sq.Rank() == chess.Rank8 {
				return invalid("a pawn stands on %s", sq)
			}
		}
	}
	for _, side := range []chess.Color{chess.White, chess.Black} {
		n := count[side]
		if n[chess.King] != 1 {
			return invalid("each side needs exactly one king")
		}
		// Stockfish's own check: pieces beyond the starting set must come from promoted pawns.
		if n[chess.Pawn] > 8 {
			return invalid("%s has more than 8 pawns", side.Name())
		}
		extra := max(0, n[chess.Knight]-2) + max(0, n[chess.Bishop]-2) + max(0, n[chess.Rook]-2) + max(0, n[chess.Queen]-1)
		if extra > 8-n[chess.Pawn] {
			return invalid("%s has more pieces than promotions could make", side.Name())
		}
	}
	// The side to move must not be able to take the other king: that king would be in check
	// with its own side not to move, which no game can reach.
	enemy := kings[pos.Turn().Other()]
	for _, list := range [][]chess.Move{pos.ValidMoves(), pos.UnsafeMoves()} {
		for _, m := range list {
			if m.S2() == enemy {
				return invalid("the side not to move is in check")
			}
		}
	}
	return nil
}

// clocks refuses move counters out of Stockfish's range.
func clocks(halfmove, fullmove string) error {
	h, err1 := strconv.Atoi(halfmove)
	f, err2 := strconv.Atoi(fullmove)
	if err1 != nil || err2 != nil || h < 0 || h > 32767 || f < 1 || f > 100000 {
		return invalid("the move counters are out of range (halfmove 0-32767, fullmove 1-100000)")
	}
	return nil
}

// enPassant keeps the square only as Stockfish does: on the third rank from the side that just
// moved, with that side's pawn in front of it and nothing on it or behind it. Any other square
// would let the library accept a capture the engine refuses.
func enPassant(b *chess.Board, turn chess.Color, field string) string {
	if len(field) != 2 || field[0] < 'a' || field[0] > 'h' {
		return "-"
	}
	file := chess.Square(field[0] - 'a')
	at := func(rank int) chess.Piece { return b.Piece(file + chess.Square(8*(rank-1))) }
	if turn == chess.White && field[1] == '6' && at(5) == chess.BlackPawn && at(6) == chess.NoPiece && at(7) == chess.NoPiece {
		return field
	}
	if turn == chess.Black && field[1] == '3' && at(4) == chess.WhitePawn && at(3) == chess.NoPiece && at(2) == chess.NoPiece {
		return field
	}
	return "-"
}

// castling keeps only the rights whose king and rook still stand on their starting squares.
func castling(b *chess.Board, rights string) string {
	has := func(sq chess.Square, p chess.Piece) bool { return b.Piece(sq) == p }
	keep := map[rune]bool{
		'K': has(chess.E1, chess.WhiteKing) && has(chess.H1, chess.WhiteRook),
		'Q': has(chess.E1, chess.WhiteKing) && has(chess.A1, chess.WhiteRook),
		'k': has(chess.E8, chess.BlackKing) && has(chess.H8, chess.BlackRook),
		'q': has(chess.E8, chess.BlackKing) && has(chess.A8, chess.BlackRook),
	}
	var out strings.Builder
	for _, r := range "KQkq" {
		if strings.ContainsRune(rights, r) && keep[r] {
			out.WriteRune(r)
		}
	}
	if out.Len() == 0 {
		return "-"
	}
	return out.String()
}

// Resolve960 checks a Chess960 position and plays moves on it. No maintained Go library knows
// 960 castling, so the board is checked as any other with the castling rights set aside, and
// the moves are replayed without castling: a castling move is refused (the caller sends the
// moves since the last castling or change of castling rights, which is all repetition needs). A
// right is kept only where the king of its colour stands on its back rank with a rook of its
// colour on the right's file (KQkq name the outermost rooks), and is lost when that king or rook
// moves or the rook is taken. Rights are written as Shredder letters, which Stockfish reads with
// UCI_Chess960.
func Resolve960(fen string, moves []string) (Position, error) {
	fields := strings.Fields(fen)
	if len(fields) != 6 {
		return Position{}, invalid("a FEN has six fields, this one has %d", len(fields))
	}
	rights := fields[2]
	fields[2] = "-"
	opt, err := chess.FEN(strings.Join(fields, " "))
	if err != nil {
		return Position{}, invalid("the FEN does not parse")
	}
	pos := chess.NewGame(opt).Position()
	if err := searchable(pos); err != nil {
		return Position{}, err
	}
	if err := clocks(fields[4], fields[5]); err != nil {
		return Position{}, err
	}
	fields[3] = enPassant(pos.Board(), pos.Turn(), fields[3])
	if opt, err = chess.FEN(strings.Join(fields, " ")); err != nil {
		return Position{}, invalid("the FEN does not parse")
	}
	game := chess.NewGame(opt)
	rights = castling960(game.Position().Board(), rights)
	start := append([]string(nil), fields...)
	start[2] = rights
	for i, m := range moves {
		from, to := square(m[:2]), square(m[2:4])
		board := game.Position().Board()
		if err := game.PushNotationMove(m, chess.UCINotation{}, nil); err != nil {
			return Position{}, invalid("move %d (%s) is not legal in that position (castling is sent as the position after it)", i+1, m)
		}
		rights = afterMove(rights, board.Piece(from), from, to)
	}
	final := game.Position()
	fields = strings.Fields(final.String())
	if fields[3] != "-" && !canTakeEnPassant(final) {
		fields[3] = "-"
	}
	fields[2] = rights
	side := byte('w')
	if final.Turn() == chess.Black {
		side = 'b'
	}
	halfmove, _ := strconv.Atoi(fields[4])
	return Position{
		StartFEN:   strings.Join(start, " "),
		Moves:      append([]string(nil), moves...),
		FEN:        strings.Join(fields, " "),
		EPD:        strings.Join(fields[:4], " "),
		SideToMove: side,
		Halfmove:   halfmove,
		History:    history(game.Positions(), halfmove),
		// The library cannot see a castling move: with a right left, the engine decides.
		Terminal: rights == "-" && len(final.ValidMoves()) == 0,
		Chess960: true,
	}, nil
}

func square(name string) chess.Square {
	return chess.Square(int(name[1]-'1')*8 + int(name[0]-'a'))
}

// afterMove drops the Shredder rights a move ends: all of a side's when its king moves, one when
// its rook leaves the right's square or is taken there.
func afterMove(rights string, moved chess.Piece, from, to chess.Square) string {
	var out strings.Builder
	for _, r := range rights {
		color, rank := chess.White, 0
		if r >= 'a' && r <= 'z' {
			color, rank = chess.Black, 7
		}
		if r == '-' || (moved.Type() == chess.King && moved.Color() == color) {
			continue
		}
		rookSquare := chess.Square(rank*8 + int(r&^0x20-'A'))
		if from == rookSquare || to == rookSquare {
			continue
		}
		out.WriteRune(r)
	}
	if out.Len() == 0 {
		return "-"
	}
	return out.String()
}

// castling960 keeps the rights whose king and rook stand on their back rank, as Shredder letters,
// White's first, each side's from the h-file to the a-file.
func castling960(b *chess.Board, rights string) string {
	kept := map[chess.Color]map[int]bool{chess.White: {}, chess.Black: {}}
	for _, r := range rights {
		color, rank := chess.White, 0
		if r >= 'a' && r <= 'z' {
			color, rank = chess.Black, 7
		}
		king, rook := chess.WhiteKing, chess.WhiteRook
		if color == chess.Black {
			king, rook = chess.BlackKing, chess.BlackRook
		}
		at := func(file int) chess.Piece { return b.Piece(chess.Square(rank*8 + file)) }
		kingFile := -1
		for f := 0; f < 8; f++ {
			if at(f) == king {
				kingFile = f
			}
		}
		if kingFile < 0 {
			continue
		}
		file := -1
		switch u := r &^ 0x20; {
		case u == 'K': // the outermost rook on the king's h-side
			for f := 7; f > kingFile && file < 0; f-- {
				if at(f) == rook {
					file = f
				}
			}
		case u == 'Q': // the outermost rook on the king's a-side
			for f := 0; f < kingFile && file < 0; f++ {
				if at(f) == rook {
					file = f
				}
			}
		case u >= 'A' && u <= 'H':
			if f := int(u - 'A'); f != kingFile && at(f) == rook {
				file = f
			}
		}
		if file >= 0 {
			kept[color][file] = true
		}
	}
	var out strings.Builder
	for _, color := range []chess.Color{chess.White, chess.Black} {
		for f := 7; f >= 0; f-- {
			if kept[color][f] {
				letter := byte('A' + f)
				if color == chess.Black {
					letter += 'a' - 'A'
				}
				out.WriteByte(letter)
			}
		}
	}
	if out.Len() == 0 {
		return "-"
	}
	return out.String()
}
