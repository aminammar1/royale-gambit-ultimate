package puzzle

import "testing"

func TestTheClimb(t *testing.T) {
	// A new player aims at 1200; twenty first-try solves take a 2000 player to 3000, and no further.
	c := ClimbFrom
	if w := Windows(1500, c, 0)[0]; w != [2]int{1150, 1300} {
		t.Errorf("a new player %v", w)
	}
	for range 26 {
		c = Climb(c, true)
	}
	if c != ClimbMax || Windows(2000, c, 0)[0] != [2]int{2950, 3100} {
		t.Errorf("at the top: %d %v", c, Windows(2000, c, 0)[0])
	}
	// A miss steps back a little, not to the start, and never below it.
	if c = Climb(c, false); c != ClimbMax-ClimbBack {
		t.Errorf("after a miss: %d", c)
	}
	if got := Climb(ClimbFrom+40, false); got != ClimbFrom {
		t.Errorf("the floor: %d", got)
	}
	// Each window holds the one before it, and the floor holds.
	ws := Windows(700, 150, 650)
	for i := 1; i < len(ws); i++ {
		if ws[i][0] > ws[i-1][0] || ws[i][1] < ws[i-1][1] || ws[i][0] < 650 {
			t.Errorf("windows %v", ws)
		}
	}
}

func TestALevelRisesThroughItsBand(t *testing.T) {
	prev := 0
	for solved := 0; solved <= 12; solved++ {
		w := LevelWindows(1200, 1400, solved)
		if w[0][0] < 1200 || w[0][1] > 1399 || w[0][0] < prev || w[1] != [2]int{1200, 1399} {
			t.Fatalf("solved %d: %v", solved, w)
		}
		prev = w[0][0]
	}
	if w := LevelWindows(1200, 1400, 0)[0]; w != [2]int{1200, 1260} {
		t.Errorf("a new level starts at its foot: %v", w)
	}
	if w := LevelWindows(1200, 1400, 9)[0]; w != [2]int{1340, 1399} {
		t.Errorf("the tenth puzzle is near the top: %v", w)
	}
}

func TestARunStartsBelowTheRating(t *testing.T) {
	for rating, want := range map[int]int{800: 1000, 1500: 1100, 2400: 2000} {
		if got := RunStart(rating); got != want {
			t.Errorf("RunStart(%d) = %d, want %d", rating, got, want)
		}
	}
}

func TestARunStaysInsideTheSet(t *testing.T) {
	// The seed tops out near 2975: a 2400 player's 60 puzzles climb from 2000 to below it.
	start, step := RunLadder(2400, 2975, 60)
	if start != 2000 || start+59*step > 2875 || step < 10 {
		t.Errorf("2400: start %d, step %d", start, step)
	}
	// Room enough: the full step.
	if start, step := RunLadder(1000, 2975, 40); start != 1000 || step != RunStep {
		t.Errorf("1000: start %d, step %d", start, step)
	}
	// Past the top: the run sits at the top.
	if start, step := RunLadder(3500, 2975, 60); start != 2875 || step != 0 {
		t.Errorf("3500: start %d, step %d", start, step)
	}
}
