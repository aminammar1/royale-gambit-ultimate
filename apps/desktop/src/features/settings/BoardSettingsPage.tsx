import { useMemo } from "react";
import { Link } from "react-router";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { fenAt, legalTargets, load } from "../../chess/game";
import {
  ARROW_STYLES,
  ARROW_STYLE_NAMES,
  BOARD_THEMES,
  colourValue,
  HIGHLIGHT_COLOURS,
  HIGHLIGHT_NAMES,
  PIECE_SETS,
  PIECE_SPEEDS,
  settingsDb,
  useSettings,
  type HighlightColour,
  type PieceSet,
  type PieceSpeed,
} from "../../db/settings";
import { Masthead } from "../../ui/Masthead";
import { Arrow } from "../board/DrawingLayer";
import { ThemedBoard } from "../board/ThemedBoard";
import { playBoardSound } from "../../audio/boardSounds";
import { pieceImage } from "../board/pieces";
import { BOARD_THEME_COLOURS, BOARD_THEME_NAMES, DISPLAY_ROWS, PIECE_SET_NAMES } from "./boardThemes";

const PIECE_SPEED_NAMES: Record<PieceSpeed, string> = { fast: "Fast", normal: "Normal", slow: "Slow", off: "Off" };

/** One row of colour swatches (Highlight, Marked squares, Arrows), the chosen one framed in ink. */
function ColourRow({
  id,
  label,
  note,
  value,
  onChange,
}: {
  id: string;
  label: string;
  note: string;
  value: HighlightColour;
  onChange: (c: HighlightColour) => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-rule py-3">
      <dt>
        <span id={id} className="label block text-ink">
          {label}
        </span>
        <span className="font-body text-[length:var(--text-sm)] text-ink-2">{note}</span>
      </dt>
      <dd role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-1">
        {HIGHLIGHT_COLOURS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            aria-label={HIGHLIGHT_NAMES[c]}
            title={HIGHLIGHT_NAMES[c]}
            onClick={() => onChange(c)}
            className={`size-7 rounded-[var(--radius)] border p-0.5 ${value === c ? "border-ink" : "border-transparent hover:border-ink-2"}`}
          >
            <span className="block size-full border border-ink-2" style={{ background: colourValue(c) }} />
          </button>
        ))}
      </dd>
    </div>
  );
}

/** The preview of the board: after 3… a6 of a Ruy Lopez, the knight on f3 picked. */
const PREVIEW = load("1. e4 e5 2. Nf3 Nc6 3. Bb5 a6");

/** A 2×2 corner of a board in one theme: the theme's own tokens, scoped to the swatch. */
function Swatch({ theme }: { theme: (typeof BOARD_THEMES)[number] }) {
  return (
    <span data-board={theme} aria-hidden className="grid size-11 shrink-0 grid-cols-2 border border-ink-2">
      <span className="board-light" />
      <span className="board-dark" />
      <span className="board-dark" />
      <span className="board-light" />
    </span>
  );
}

/** A white king and a black queen of `set`, on the chosen board's light square. */
function PieceSample({ set }: { set: PieceSet }) {
  if (set === "cburnett") {
    return (
      <span
        aria-hidden
        className="board-light flex size-11 shrink-0 items-center justify-center border border-ink-2 font-masthead text-[1.6rem] leading-none"
      >
        ♔♛
      </span>
    );
  }
  return (
    <span aria-hidden className="board-light flex size-11 shrink-0 items-center justify-center border border-ink-2">
      <img src={pieceImage(set, "wK")} alt="" className="size-5" />
      <img src={pieceImage(set, "bQ")} alt="" className="size-5" />
    </span>
  );
}

/**
 * Board & pieces (board design/newsprint/board-customization.png, M2, pulled forward): the
 * square colours on the left, a live preview in the middle, the display switches on the right.
 * Saved on this machine, applied to every board at once. Piece sets: the free ones bundled in
 * src/assets/pieces until Amine's print set lands (ADR-04); sounds and saved themes come later.
 */
export function BoardSettingsPage() {
  const edition = useEdition();
  const theme = useSettings((s) => s.boardTheme);
  const display = useSettings((s) => s.display);
  const pieces = useSettings((s) => s.pieces);
  const sounds = useSettings((s) => s.sounds);
  const pieceSpeed = useSettings((s) => s.pieceSpeed);
  const highlight = useSettings((s) => s.highlight);
  const markColour = useSettings((s) => s.markColour);
  const arrowColour = useSettings((s) => s.arrowColour);
  const arrowStyle = useSettings((s) => s.arrowStyle);
  const game = PREVIEW.ok ? PREVIEW.game : undefined;
  const fen = game ? fenAt(game, game.plies.length) : "";
  const last = game?.plies.at(-1);
  const targets = useMemo(() => (fen ? legalTargets(fen, "f3") : []), [fen]);

  return (
    <>
      <Masthead
        kicker="Settings"
        title="Board & pieces"
        dateline={[`${edition} edition`, editionDate(new Date()), "Applies to every board", "Live preview"]}
        actions={
          <>
            <button
              type="button"
              onClick={settingsDb.resetBoard}
              className="label text-ink underline-offset-4 hover:underline"
            >
              Reset
            </button>
            <Link to="/settings" className="label text-ink underline-offset-4 hover:underline">
              Done
            </Link>
          </>
        }
      />
      <div className="grid grid-cols-[25rem_minmax(0,1fr)_16rem] py-8 max-[1279px]:grid-cols-[23rem_minmax(0,1fr)] max-[1279px]:gap-y-8 max-[1023px]:grid-cols-1">
        <section aria-labelledby="squares" className="pr-6 max-[1023px]:pr-0">
          <h2 id="squares" className="border-b border-ink pb-3 font-masthead text-[length:var(--text-2xl)] font-bold">
            Square colours
          </h2>
          <div role="radiogroup" aria-labelledby="squares" className="mt-4 grid grid-cols-2 gap-2">
            {BOARD_THEMES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={theme === t}
                onClick={() => settingsDb.setBoardTheme(t)}
                title={BOARD_THEME_COLOURS[t]}
                className={`flex items-center gap-2 rounded-[var(--radius)] border px-2 py-2 text-left ${
                  theme === t ? "border-ink bg-paper-2" : "border-ink-2 hover:border-ink"
                }`}
              >
                <Swatch theme={t} />
                <span className="min-w-0 flex-1 font-body text-[length:var(--text-sm)] leading-tight font-semibold break-words text-ink">
                  {BOARD_THEME_NAMES[t]}
                </span>
              </button>
            ))}
          </div>

          <h2
            id="pieces"
            className="mt-8 border-b border-ink pb-3 font-masthead text-[length:var(--text-2xl)] font-bold"
          >
            Piece set
          </h2>
          <div role="radiogroup" aria-labelledby="pieces" className="mt-4 grid grid-cols-2 gap-2">
            {PIECE_SETS.map((set) => (
              <button
                key={set}
                type="button"
                role="radio"
                aria-checked={pieces === set}
                onClick={() => settingsDb.setPieces(set)}
                title={PIECE_SET_NAMES[set].by}
                className={`flex items-center gap-2 rounded-[var(--radius)] border px-2 py-2 text-left ${
                  pieces === set ? "border-ink bg-paper-2" : "border-ink-2 hover:border-ink"
                }`}
              >
                <PieceSample set={set} />
                <span className="min-w-0 flex-1 font-body text-[length:var(--text-sm)] leading-tight font-semibold break-words text-ink">
                  {PIECE_SET_NAMES[set].name}
                </span>
              </button>
            ))}
          </div>
          <p className="mt-4 font-body text-[length:var(--text-xs)] text-ink-2">
            Free sets, credited in the app&apos;s sources. Your own print set joins them when it lands.
          </p>
        </section>

        <section
          aria-label="Preview"
          className="border-x border-rule px-6 max-[1279px]:border-r-0 max-[1023px]:border-x-0 max-[1023px]:px-0"
        >
          {/* Kept in view while the settings beside it scroll, so each change shows on it. */}
          <div className="sticky top-6 mx-auto max-w-[min(100%,calc(100vh-15rem))]">
            {game ? (
              <ThemedBoard
                id="preview-board"
                fen={fen}
                orientation="white"
                onMove={() => false}
                interactive={false}
                lastMove={last ? { from: last.from, to: last.to } : undefined}
                selected="f3"
                targets={targets}
                arrows={[{ from: "b5", to: "a4", best: true }]}
                drawn={[
                  { from: "d2", to: "d4" },
                  { from: "b1", to: "c3" },
                ]}
                display={display}
                label="Preview board"
              />
            ) : null}
            <p className="numeric mt-3 flex justify-between gap-4 text-[length:var(--text-sm)] text-ink-2">
              <span>Preview · after 3… a6 · Nf3 picked · two arrows drawn</span>
              <span>
                {BOARD_THEME_NAMES[theme]} · {PIECE_SET_NAMES[pieces].name}
              </span>
            </p>
          </div>
        </section>

        <section
          aria-labelledby="display"
          className="pl-6 max-[1279px]:col-span-2 max-[1279px]:pl-0 max-[1023px]:col-span-1"
        >
          <h2 id="display" className="border-b border-ink pb-3 font-masthead text-[length:var(--text-2xl)] font-bold">
            Display
          </h2>
          <dl>
            {DISPLAY_ROWS.map((row) => (
              <div key={row.name} className="flex items-center justify-between gap-4 border-b border-rule py-3">
                <dt>
                  <span className="label block text-ink">{row.label}</span>
                  <span className="font-body text-[length:var(--text-sm)] text-ink-2">{row.note}</span>
                </dt>
                <dd>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={display[row.name]}
                    aria-label={row.label}
                    onClick={() => settingsDb.setDisplay(row.name, !display[row.name])}
                    className="label min-w-14 border border-ink-2 px-3 py-1 text-ink hover:border-ink"
                  >
                    {display[row.name] ? "On" : "Off"}
                  </button>
                </dd>
              </div>
            ))}
            <div className="flex flex-col gap-2 border-b border-rule py-3">
              <dt>
                <span id="piece-speed" className="label block text-ink">
                  Piece speed
                </span>
                <span className="font-body text-[length:var(--text-sm)] text-ink-2">How fast a piece glides</span>
              </dt>
              <dd role="radiogroup" aria-labelledby="piece-speed" className="flex flex-wrap">
                {PIECE_SPEEDS.map((speed, i) => (
                  <button
                    key={speed}
                    type="button"
                    role="radio"
                    aria-checked={pieceSpeed === speed}
                    onClick={() => settingsDb.setPieceSpeed(speed)}
                    className={`label border border-ink-2 px-2.5 py-1 ${i > 0 ? "-ml-px" : ""} ${
                      pieceSpeed === speed ? "relative border-ink bg-ink text-paper" : "text-ink hover:border-ink"
                    }`}
                  >
                    {PIECE_SPEED_NAMES[speed]}
                  </button>
                ))}
              </dd>
            </div>
            <ColourRow
              id="highlight-colour"
              label="Highlight"
              note="The picked piece and the last move"
              value={highlight}
              onChange={settingsDb.setHighlight}
            />
            <ColourRow
              id="mark-colour"
              label="Marked squares"
              note="Right-click a square to mark it"
              value={markColour}
              onChange={settingsDb.setMarkColour}
            />
            <ColourRow
              id="arrow-colour"
              label="Arrows"
              note="Right-drag from one square to another"
              value={arrowColour}
              onChange={settingsDb.setArrowColour}
            />
            <div className="flex flex-col gap-2 border-b border-rule py-3">
              <dt>
                <span id="arrow-style" className="label block text-ink">
                  Arrow style
                </span>
                <span className="font-body text-[length:var(--text-sm)] text-ink-2">How your arrows are drawn</span>
              </dt>
              <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span role="radiogroup" aria-labelledby="arrow-style" className="flex gap-1">
                  {ARROW_STYLES.map((style) => (
                    <button
                      key={style}
                      type="button"
                      role="radio"
                      aria-checked={arrowStyle === style}
                      aria-label={ARROW_STYLE_NAMES[style]}
                      title={ARROW_STYLE_NAMES[style]}
                      onClick={() => settingsDb.setArrowStyle(style)}
                      className={`h-8 w-10 rounded-[var(--radius)] border p-0.5 ${
                        arrowStyle === style ? "border-ink" : "border-transparent hover:border-ink-2"
                      }`}
                    >
                      {/* The style drawn small: an arrow across two squares, in the arrows' colour. */}
                      <svg aria-hidden viewBox="0 7 3 1" className="board-light size-full">
                        <Arrow
                          d={{ from: "a1", to: "c1" }}
                          flipped={false}
                          colour={colourValue(arrowColour)}
                          style={style}
                        />
                      </svg>
                    </button>
                  ))}
                </span>
                <span className="font-body text-[length:var(--text-sm)] text-ink">{ARROW_STYLE_NAMES[arrowStyle]}</span>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 border-b border-rule py-3">
              <dt>
                <span className="label block text-ink">Sounds</span>
                <span className="font-body text-[length:var(--text-sm)] text-ink-2">A wooden knock on each move</span>
              </dt>
              <dd>
                <button
                  type="button"
                  role="switch"
                  aria-checked={sounds}
                  aria-label="Sounds"
                  onClick={() => {
                    settingsDb.setSounds(!sounds);
                    if (!sounds) void playBoardSound("move");
                  }}
                  className="label min-w-14 border border-ink-2 px-3 py-1 text-ink hover:border-ink"
                >
                  {sounds ? "On" : "Off"}
                </button>
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </>
  );
}
