//! Stockfish's UCI output: `info` and `bestmove` lines. Knows nothing about chess rules; scores
//! leave here from White's point of view (ENGINE.md, "Parsing info lines"), as the `analysis`
//! service's parser does, held to the same fixtures (`contracts/fixtures/uci/`).

use serde::Serialize;

/// An evaluation: centipawns, or moves to mate (positive when White mates, once for White).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Score {
    Cp(i32),
    Mate(i32),
}

/// One principal variation, shaped as the `Line` schema of `contracts/openapi/analysis.yaml`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Line {
    pub multipv: u32,
    pub depth: u32,
    pub score: Score,
    /// Win, draw, loss per mille.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wdl: Option<[u32; 3]>,
    pub pv: Vec<String>,
}

impl Line {
    /// Turns a line read with Black to move to White's view: the score changes sign and the
    /// win/draw/loss triple is reversed.
    pub fn for_white(mut self, black_to_move: bool) -> Self {
        if black_to_move {
            self.score = match self.score {
                Score::Cp(n) => Score::Cp(-n),
                Score::Mate(n) => Score::Mate(-n),
            };
            self.wdl = self.wdl.map(|[w, d, l]| [l, d, w]);
        }
        self
    }
}

/// Reads an `info` line. None for lines that are not shown: `info string`, lines without a pv
/// or a score (currmove reports, the mated-at-root line), bound scores and malformed lines. The
/// score is still the side to move's; see `Line::for_white`.
pub fn parse_info(line: &str) -> Option<Line> {
    let f: Vec<&str> = line.split_whitespace().collect();
    if f.len() < 2 || f[0] != "info" || f[1] == "string" {
        return None;
    }
    let (mut depth, mut multipv, mut score, mut wdl, mut pv) = (0, 1, None, None, Vec::new());
    let mut i = 1;
    while i < f.len() {
        match f[i] {
            "depth" => {
                if let Some(n) = num(&f, i + 1) {
                    depth = n;
                    i += 1;
                }
            }
            "multipv" => {
                if let Some(n) = num(&f, i + 1) {
                    multipv = n;
                    i += 1;
                }
            }
            "score" => {
                let n: i32 = f.get(i + 2)?.parse().ok()?;
                score = Some(match *f.get(i + 1)? {
                    "cp" => Score::Cp(n),
                    "mate" => Score::Mate(n),
                    _ => return None,
                });
                i += 2;
                // A bound is not an evaluation: never shown.
                if matches!(f.get(i + 1), Some(&"lowerbound" | &"upperbound")) {
                    return None;
                }
            }
            "wdl" => {
                wdl = Some([num(&f, i + 1)?, num(&f, i + 2)?, num(&f, i + 3)?]);
                i += 3;
            }
            "pv" => {
                pv = f[i + 1..].iter().map(|m| m.to_string()).collect();
                break;
            }
            _ => {}
        }
        i += 1;
    }
    if pv.is_empty() {
        return None;
    }
    Some(Line {
        multipv,
        depth,
        score: score?,
        wdl,
        pv,
    })
}

/// Reads a `bestmove` line: None for any other line, Some(None) for `bestmove (none)` (no legal
/// move).
pub fn parse_bestmove(line: &str) -> Option<Option<String>> {
    let mut f = line.split_whitespace();
    if f.next()? != "bestmove" {
        return None;
    }
    Some(f.next().filter(|m| *m != "(none)").map(str::to_string))
}

fn num(f: &[&str], i: usize) -> Option<u32> {
    f.get(i)?.parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn fixtures() -> Value {
        serde_json::from_str(include_str!(
            "../../../../../contracts/fixtures/uci/info-lines.json"
        ))
        .expect("fixture parses")
    }

    #[test]
    fn info_fixtures() {
        let cases = fixtures()["info"].as_array().expect("info cases").clone();
        assert!(!cases.is_empty());
        for case in cases {
            let name = case["name"].as_str().expect("name");
            let black = case["side_to_move"] == "b";
            let got = parse_info(case["line"].as_str().expect("line"))
                .map(|l| serde_json::to_value(l.for_white(black)).expect("serializes"));
            let want = (!case["expect"].is_null()).then(|| case["expect"].clone());
            assert_eq!(got, want, "{name}");
        }
    }

    #[test]
    fn bestmove_fixtures() {
        for case in fixtures()["bestmove"].as_array().expect("bestmove cases") {
            let want = case["expect"].as_str().map(str::to_string);
            assert_eq!(
                parse_bestmove(case["line"].as_str().expect("line")),
                Some(want)
            );
        }
        assert_eq!(parse_bestmove("info depth 1"), None);
    }

    #[test]
    fn malformed_lines_are_skipped() {
        for line in [
            "info depth 3 score cp",
            "info depth 3 score cp x pv e2e4",
            "info depth 3 score wdl 1 2 pv e2e4",
            "info depth 3 score cp 5 wdl 1 2",
            "info",
            "",
        ] {
            assert_eq!(parse_info(line), None, "{line}");
        }
    }
}
