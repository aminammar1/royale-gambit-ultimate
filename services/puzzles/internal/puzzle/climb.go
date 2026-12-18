package puzzle

import "math"

// The climb: puzzles get harder step by step while the player keeps solving them.
const (
	// ClimbStep is how far above their rating a rated puzzle is aimed for each first-try solve in
	// a row; ClimbMax caps it. A miss (or a hint, or the solution) ends the streak and the climb.
	ClimbStep = 25
	ClimbMax  = 300
	// LevelStep is how far a ladder level's puzzles rise for each first-try solve in its band;
	// levelWidth is the slice of the band a puzzle is picked from.
	LevelStep  = 20
	levelWidth = 60
	// A run (Storm, Rush) starts RunBelow under the player's rating, never under RunFloor, and
	// rises RunStep a puzzle.
	RunBelow = 600
	RunFloor = 600
	RunStep  = 35
)

// Climb is how far above the rating the next rated puzzle aims after streak first-try solves.
func Climb(streak int) int { return min(ClimbStep*max(streak, 0), ClimbMax) }

// Windows are the rating windows a rated puzzle is looked for in, in order: just above the
// climb's target first, then wider around it, then anything.
func Windows(rating, streak, floor int) [][2]int {
	t := rating + Climb(streak)
	out := [][2]int{{max(t-50, floor), t + 100}}
	for _, w := range []int{200, 400, 800, math.MaxInt32 / 2} {
		out = append(out, [2]int{max(t-w, floor), t + w})
	}
	return out
}

// LevelWindows are where a ladder level [lo, hi) looks after solved first-try solves in it: a
// slice that rises with them, then the whole band.
func LevelWindows(lo, hi, solved int) [][2]int {
	from := min(lo+LevelStep*max(solved, 0), hi-levelWidth)
	from = max(from, lo)
	return [][2]int{{from, min(from+levelWidth, hi-1)}, {lo, hi - 1}}
}

// RunStart is the rating a run's first puzzle is aimed at; step i aims RunStep*i higher.
func RunStart(rating int) int { return max(RunFloor, rating-RunBelow) }

// RunLadder is where a run of n puzzles starts and how far it rises a puzzle, given top, the set's
// highest rating: from RunStart, by RunStep, squeezed so the last step still aims inside the set
// (a strong player's run would otherwise climb past every puzzle).
func RunLadder(rating, top, n int) (start, step int) {
	last := top - 100 // a step's window reaches 100 above its aim
	start = min(RunStart(rating), max(last, RunFloor))
	step = RunStep
	if n > 1 && start+(n-1)*step > last {
		step = max(0, (last-start)/(n-1))
	}
	return start, step
}
