package puzzle

import "testing"

func TestTheClimb(t *testing.T) {
	for streak, want := range map[int]int{-1: 0, 0: 0, 1: 25, 4: 100, 12: 300, 50: 300} {
		if got := Climb(streak); got != want {
			t.Errorf("Climb(%d) = %d, want %d", streak, got, want)
		}
	}
	// No streak: just above the rating, as before; ten solves in a row: 250 higher.
	if w := Windows(1500, 0, 0)[0]; w != [2]int{1450, 1600} {
		t.Errorf("first window %v", w)
	}
	if w := Windows(1500, 10, 0)[0]; w != [2]int{1700, 1850} {
		t.Errorf("after ten solves %v", w)
	}
	// Each window holds the one before it, and the floor holds.
	ws := Windows(700, 3, 650)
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
	for rating, want := range map[int]int{800: 600, 1500: 900, 2400: 1800} {
		if got := RunStart(rating); got != want {
			t.Errorf("RunStart(%d) = %d, want %d", rating, got, want)
		}
	}
}

func TestARunStaysInsideTheSet(t *testing.T) {
	// The seed tops out near 2975: a 2400 player's 60 puzzles climb from 1800 to below it.
	start, step := RunLadder(2400, 2975, 60)
	if start != 1800 || start+59*step > 2875 || step < 15 {
		t.Errorf("2400: start %d, step %d", start, step)
	}
	// Room enough: the full step.
	if start, step := RunLadder(1000, 2975, 60); start != 600 || step != RunStep {
		t.Errorf("1000: start %d, step %d", start, step)
	}
	// Past the top: the run sits at the top.
	if start, step := RunLadder(3500, 2975, 60); start != 2875 || step != 0 {
		t.Errorf("3500: start %d, step %d", start, step)
	}
}
