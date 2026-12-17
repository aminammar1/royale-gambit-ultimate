import { BookOpen, Lock, X } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { Link, useNavigate, useParams } from "react-router";
import { newGame, toPgn, type Game } from "../../../chess/game";
import { booksDb, useBooks, type Book, type BookPosition } from "../../../db/books";
import { Button } from "../../../ui/Button";
import { LearnMasthead } from "../LearnMasthead";
import { gameOf, positionLabel, StudyBoard } from "../StudyBoard";
import "./book.css";
import { aspectOf, openPdf, pageCanvas, type Pdf } from "./pdf";
import { nextPage, pagesText, previousPage, spreadOf, turnOf, type Spread } from "./spread";

const TURN_MS = 620;
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

const onResize = (change: () => void) => {
  window.addEventListener("resize", change);
  return () => window.removeEventListener("resize", change);
};
/** Below this width the book shows one page at a time, whatever was chosen. */
const TWO_PAGES_FROM = 480;
/** The board's column (design canvas, Book · open: 402 px), and how far the divider moves it. */
const BOARD_PX = { start: 400, min: 320, max: 640 };

const dayOf = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** The route: the shelf, or one book by its id, remounted per book. */
export function BookRoute() {
  const { id } = useParams();
  const loaded = useBooks((s) => s.loaded);
  useEffect(() => {
    if (!loaded) void booksDb.load();
  }, [loaded]);
  const book = useBooks((s) => s.books.find((b) => String(b.id) === id));
  if (id === undefined) return <Shelf />;
  if (!loaded) return <BookMasthead title="Books" lines={[]} />;
  if (!book)
    return (
      <>
        <BookMasthead title="Books" lines={[]} />
        <p className="py-8 font-body text-ink-2 italic">
          This book is not on this computer any more.{" "}
          <Link to="/learn/books" className="text-ink underline underline-offset-4">
            To your books
          </Link>
        </p>
      </>
    );
  return <Reader key={book.id} book={book} />;
}

function BookMasthead({ title, lines, kicker = "Learn · Books" }: { title: string; lines: string[]; kicker?: string }) {
  return <LearnMasthead kicker={kicker} title={title} dateline={[...lines, "Kept on this computer only"]} />;
}

/** Open a PDF… and a PDF dropped on the window, both opening the book. */
function useOpenBook() {
  const navigate = useNavigate();
  const [error, setError] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const open = () => {
    setError(undefined);
    booksDb.pick().then(
      (book) => book && navigate(`/learn/books/${book.id}`),
      (e: unknown) => setError(typeof e === "string" ? e : "The book could not be opened."),
    );
  };
  useEffect(
    () =>
      booksDb.onDrop({
        dragging: setDragging,
        filed: (books) => {
          setError(undefined);
          if (books[0]) navigate(`/learn/books/${books[0].id}`);
        },
        failed: setError,
      }),
    [navigate],
  );
  return { open, error, dragging };
}

/** Books, the shelf (design canvas, Book · shelf): open a PDF, and the books opened before. */
function Shelf() {
  const books = useBooks((s) => s.books);
  const { open, error, dragging } = useOpenBook();
  return (
    <>
      <BookMasthead
        title="Books"
        lines={["Your own PDFs", `${books.length} ${books.length === 1 ? "book" : "books"}`]}
      />
      <div className="flex flex-wrap gap-10 pt-8 pb-8">
        <section aria-label="Open a book" className="flex min-w-[20rem] flex-[1_1_28rem] flex-col">
          <div
            className={`flex flex-col items-center border border-dashed px-8 py-12 text-center ${dragging ? "border-ink bg-paper-2" : "border-ink-2"}`}
          >
            <BookOpen aria-hidden size={56} strokeWidth={1.2} />
            <h2 className="mt-3 font-masthead text-[length:var(--text-3xl)] font-bold">Read a book of your own</h2>
            <p className="mt-2 max-w-[30rem] font-body text-[length:var(--text-lg)] leading-relaxed">
              Open a chess book you have as a PDF. It reads beside a board you can play on, and the app keeps your page
              and your positions.
            </p>
            <Button variant="primary" className="mt-5" onClick={open}>
              Open a PDF…
            </Button>
            <p className="label mt-3 text-ink-2">{dragging ? "Let go to open it" : "or drop a PDF anywhere here"}</p>
            {error ? (
              <p role="alert" className="mt-3 font-body text-accent">
                <span aria-hidden>✗ </span>
                {error}
              </p>
            ) : null}
          </div>
          <p className="mt-4 flex gap-2.5 font-body text-ink-2">
            <Lock aria-hidden size={18} strokeWidth={1.5} className="mt-0.5 shrink-0" />
            <span>
              Your books stay on this computer. Royale Gambit never uploads, shares or ships a book; it only remembers
              where the file is, your page and your positions.
            </span>
          </p>
        </section>
        <aside aria-label="Your books" className="min-w-[20rem] flex-[1_1_24rem]">
          <div className="flex items-baseline justify-between border-b-2 border-ink pb-1.5">
            <h2 className="font-masthead text-[length:var(--text-xl)] font-bold">Your books</h2>
            <span className="label text-ink-2">{books.length} on this computer</span>
          </div>
          {books.length === 0 ? (
            <p className="py-3 font-body text-ink-2 italic">No book yet.</p>
          ) : (
            <ul>
              {books.map((b) => (
                <li key={b.id} className="flex items-start gap-2 border-b border-rule py-3">
                  <Link to={`/learn/books/${b.id}`} className="min-w-0 flex-1 hover:underline hover:underline-offset-4">
                    <p className="flex justify-between gap-3 font-body">
                      <span className="truncate font-semibold">{b.title || b.name}</span>
                      <span className="label shrink-0 text-ink-2">{dayOf(b.updatedAt)}</span>
                    </p>
                    <p className="label mt-0.5 text-ink-2">
                      {b.name} · page {b.page}
                      {b.pages ? ` of ${b.pages}` : ""} · {b.positions.length}{" "}
                      {b.positions.length === 1 ? "position" : "positions"}
                    </p>
                    <span aria-hidden className="relative mt-2 block h-[3px] bg-rule">
                      <span
                        className="absolute inset-y-0 left-0 bg-ink"
                        style={{ width: `${b.pages ? Math.round((b.page / b.pages) * 100) : 0}%` }}
                      />
                    </span>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Remove ${b.title || b.name} from your books (the file stays)`}
                    className="inline-flex size-8 items-center justify-center text-ink-2 hover:text-ink"
                    onClick={() => booksDb.remove(b.id)}
                  >
                    <X aria-hidden size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </>
  );
}

/** A page drawn by pdf.js, or blank paper where a spread has no page. */
function PageView({ pdf, n, width, height }: { pdf: Pdf; n?: number; width: number; height: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!n) return;
    let alive = true;
    pageCanvas(pdf, n, width).then(
      (source) => {
        const c = canvas.current;
        if (!alive || !c) return;
        c.width = source.width;
        c.height = source.height;
        c.getContext("2d")?.drawImage(source, 0, 0);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [pdf, n, width]);
  return (
    <div className="absolute top-0 bg-paper" style={{ width, height }}>
      {n ? <canvas ref={canvas} aria-label={`Page ${n}`} role="img" className="block size-full" /> : null}
    </div>
  );
}

type Turn = { forward: boolean; from: Spread; to: Spread; page: number };

/** Books, one book (design canvas, Book · open): the spread with its page turn, the board beside it. */
function Reader({ book }: { book: Book }) {
  const [doc, setDoc] = useState<{ pdf: Pdf; aspect: number }>();
  const [failed, setFailed] = useState<string>();
  const [page, setPage] = useState(() => Math.max(1, book.page));
  const [wantTwo, setTwo] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [turn, setTurn] = useState<Turn>();
  const [goTo, setGoTo] = useState<string>();
  const [width, setWidth] = useState(0);
  const [boardPx, setBoardPx] = useState(BOARD_PX.start);
  const [boardSide, setBoardSide] = useState<"left" | "right">("right");
  const [game, setGame] = useState<Game>(() => newGame());
  const [cursor, setCursor] = useState(0);
  const [editing, setEditing] = useState<number>();
  const box = useRef<HTMLDivElement>(null);
  const split = useRef<HTMLDivElement>(null);
  const record = useRef<Omit<Book, "updatedAt">>(book);
  const { open, error: openError } = useOpenBook();
  const pages = doc?.pdf.numPages ?? book.pages;

  const write = (change: Partial<Omit<Book, "updatedAt" | "id">>) => {
    record.current = { ...record.current, ...change };
    booksDb.save(record.current);
  };

  function showBoard(g: Game, ply: number) {
    setGame(g);
    setCursor(ply);
  }
  /** A page with a saved position brings its board back. */
  function restoreBoard(to: number, of: number, facing: boolean) {
    const s = spreadOf(to, of, facing);
    const saved = record.current.positions.find((p) => p.page === s.left || p.page === s.right);
    if (saved) showBoard(gameOf(saved.pgn), saved.ply);
  }
  const loaded = useEffectEvent((pdf: Pdf, title: string, aspect: number) => {
    setDoc({ pdf, aspect });
    const last = Math.min(Math.max(1, book.page), pdf.numPages);
    setPage(last);
    write({ title: book.title || title, pages: pdf.numPages, page: last });
    // The book opens on its board too. The width is not measured yet, so the spread chosen is used.
    restoreBoard(last, pdf.numPages, wantTwo);
  });
  useEffect(() => {
    let alive = true;
    let close = () => {};
    booksDb
      .bytes(book.id)
      .then(openPdf)
      .then(async (opened) => {
        close = opened.close;
        const aspect = await aspectOf(opened.pdf, 1);
        if (alive) loaded(opened.pdf, opened.title, aspect);
        else close();
      })
      .catch((e: unknown) => alive && setFailed(typeof e === "string" ? e : "The book could not be read."));
    return () => {
      alive = false;
      close();
    };
  }, [book.id]);

  // The room the spread has: the section's width, and the window's height less the page's frame.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc]);

  const windowHeight = useSyncExternalStore(onResize, () => window.innerHeight);
  const fitsTwo = width >= TWO_PAGES_FROM;
  const two = wantTwo && fitsTwo;
  const spread = spreadOf(page, pages, two);
  const maxHeight = Math.max(240, windowHeight - 300);
  const pageWidth = doc ? Math.floor(Math.min(width / (two ? 2 : 1), maxHeight * doc.aspect) * zoom) : 0;
  const pageHeight = doc ? Math.round(pageWidth / doc.aspect) : 0;
  const spreadWidth = two ? pageWidth * 2 : pageWidth;
  const boardPage = (boardSide === "left" ? spread.left : spread.right) ?? spread.left ?? spread.right ?? page;

  const settle = (to: number) => {
    setPage(to);
    setTurn(undefined);
    write({ page: to });
    restoreBoard(to, pages, two);
  };
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const turnTo = (to: number | undefined, forward: boolean) => {
    if (!doc || to === undefined || turn) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return settle(to);
    const target = spreadOf(to, pages, two);
    const t = turnOf(spread, target, forward);
    // The pages of the turn are drawn before it starts, so the turn moves pictures only.
    void Promise.all(
      [t.under.left, t.under.right, t.front, t.back].map((n) => n && pageCanvas(doc.pdf, n, pageWidth)),
    ).finally(() => {
      setTurn({ forward, from: spread, to: target, page: to });
      timer.current = window.setTimeout(() => settle(to), TURN_MS + 20);
    });
  };
  const next = () => turnTo(nextPage(page, pages, two), true);
  const previous = () => turnTo(previousPage(page, pages, two), false);
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    if (typing || e.altKey || e.ctrlKey || e.metaKey) return;
    // The arrow keys belong to the board when it has the focus.
    const onBoard = e.target instanceof Element && !!e.target.closest('[aria-label="Your board"]');
    if (e.key === "PageDown" || (!onBoard && e.key === "ArrowRight")) next();
    else if (e.key === "PageUp" || (!onBoard && e.key === "ArrowLeft")) previous();
    else return;
    e.preventDefault();
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const savePosition = () => {
    const p: BookPosition = { page: boardPage, note: "", pgn: toPgn(game), ply: cursor };
    const positions = [...record.current.positions, p].sort((a, b) => a.page - b.page);
    write({ positions });
    setEditing(positions.indexOf(p));
  };
  const editNote = (i: number, note: string) =>
    write({ positions: record.current.positions.map((p, k) => (k === i ? { ...p, note: note.slice(0, 500) } : p)) });
  const removePosition = (i: number) => write({ positions: record.current.positions.filter((_, k) => k !== i) });
  const positions = useBooks((s) => s.books.find((b) => b.id === book.id)?.positions ?? book.positions);

  const submitGoTo = (e: FormEvent) => {
    e.preventDefault();
    const n = Number(goTo);
    setGoTo(undefined);
    if (Number.isInteger(n) && n >= 1 && n <= pages) settle(n);
  };
  const drag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const r = split.current?.getBoundingClientRect();
    if (!r || !(e.buttons & 1)) return;
    setBoardPx(Math.min(BOARD_PX.max, Math.max(BOARD_PX.min, Math.round(r.right - e.clientX))));
  };

  const under = turn ? turnOf(turn.from, turn.to, turn.forward).under : spread;
  const leaf = turn && turnOf(turn.from, turn.to, turn.forward);
  const title = book.title || book.name;

  return (
    <>
      <BookMasthead
        kicker={`Learn · Books · ${book.name}`}
        title={title}
        lines={doc ? [pagesText(spread, pages), `Saved at page ${page}`] : []}
      />
      {failed ? (
        <div role="alert" className="mt-8 max-w-[40rem] border border-ink bg-paper-2 px-8 py-7">
          <h2 className="font-masthead text-[length:var(--text-2xl)] font-bold">This book cannot be opened</h2>
          <p className="mt-2 font-body text-[length:var(--text-lg)]">
            {failed} It was {book.name}; if it moved, open it again from where it is now. Your positions stay here.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={open}>
              Open a PDF…
            </Button>
            <Button onClick={() => booksDb.remove(book.id)}>Remove from your books</Button>
          </div>
          {openError ? <p className="mt-2 font-body text-accent">✗ {openError}</p> : null}
        </div>
      ) : (
        // The book on the left, the board in a column of its own on the right (design canvas, Book · open).
        <div ref={split} className="mt-4 flex pb-6 max-[1023px]:flex-col max-[1023px]:gap-8">
          <section aria-label="The book" className="flex min-w-0 flex-1 flex-col items-center">
            <div ref={box} className={`w-full ${zoom > 1 ? "overflow-auto" : ""}`}>
              {doc ? (
                <div
                  className="book-spread relative mx-auto box-content border border-rule"
                  style={{ width: spreadWidth, height: pageHeight }}
                >
                  {two ? (
                    <div className="absolute top-0 left-0">
                      <PageView pdf={doc.pdf} n={under.left} width={pageWidth} height={pageHeight} />
                    </div>
                  ) : null}
                  <div className="absolute top-0" style={{ left: two ? pageWidth : 0 }}>
                    <PageView pdf={doc.pdf} n={under.right} width={pageWidth} height={pageHeight} />
                  </div>
                  {leaf ? (
                    <>
                      <span
                        aria-hidden
                        className={`book-fold ${turn.forward ? "book-cast-forward" : "book-cast-back"}`}
                        style={{
                          left: turn.forward ? (two ? pageWidth : 0) : 0,
                          width: pageWidth,
                          right: "auto",
                        }}
                      />
                      <div
                        aria-hidden
                        className={`book-leaf ${turn.forward ? "book-turn-forward" : "book-turn-back"}`}
                        style={{ left: two ? pageWidth : 0, width: pageWidth, height: pageHeight }}
                      >
                        <div className="book-face">
                          <PageView pdf={doc.pdf} n={leaf.front} width={pageWidth} height={pageHeight} />
                          <span className="book-fold book-fold-front" />
                        </div>
                        <div className="book-face book-face-back">
                          <PageView pdf={doc.pdf} n={leaf.back} width={pageWidth} height={pageHeight} />
                          <span className="book-fold book-fold-back" />
                        </div>
                      </div>
                    </>
                  ) : null}
                  {two ? (
                    <span aria-hidden className="absolute inset-y-0 w-px bg-rule" style={{ left: pageWidth }} />
                  ) : null}
                  {turn || nextPage(page, pages, two) === undefined ? null : (
                    <button type="button" aria-label="Turn the page" onClick={next} className="book-corner" />
                  )}
                </div>
              ) : (
                <p className="py-16 text-center font-body text-ink-2 italic">Opening {book.name}…</p>
              )}
            </div>
            <div className="mt-3.5 flex w-full items-center gap-3.5" style={{ maxWidth: Math.max(spreadWidth, 320) }}>
              <Button onClick={previous} disabled={!doc || previousPage(page, pages, two) === undefined}>
                ‹ Previous
              </Button>
              <div className="min-w-0 flex-1 text-center">
                <p className="font-mono text-[length:var(--text-sm)]">{doc ? pagesText(spread, pages) : ""}</p>
                <span aria-hidden className="relative mt-1 block h-[3px] bg-rule">
                  <span
                    className="absolute inset-y-0 left-0 bg-ink"
                    style={{ width: `${pages ? ((spread.right ?? spread.left ?? 1) / pages) * 100 : 0}%` }}
                  />
                </span>
              </div>
              <Button variant="primary" onClick={next} disabled={!doc || nextPage(page, pages, two) === undefined}>
                Next page ›
              </Button>
            </div>
            <div
              className="mt-3 flex w-full flex-wrap items-center gap-x-5 gap-y-2"
              style={{ maxWidth: Math.max(spreadWidth, 320) }}
            >
              <span className="label text-ink-2">Show</span>
              {(["Two pages", "One page"] as const).map((label, i) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={two === (i === 0)}
                  disabled={i === 0 && !fitsTwo}
                  title={i === 0 && !fitsTwo ? "Too narrow for two pages: widen the book's side" : undefined}
                  onClick={() => setTwo(i === 0)}
                  className={`label border-b ${two === (i === 0) ? "border-ink text-ink" : "border-transparent text-ink-2"}`}
                >
                  {label}
                </button>
              ))}
              <span className="label ml-auto text-ink-2">Zoom</span>
              <span className="flex items-center gap-1 font-mono text-[length:var(--text-sm)]">
                <button
                  type="button"
                  aria-label="Zoom out"
                  disabled={zoom === ZOOMS[0]}
                  onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom as (typeof ZOOMS)[number]) - 1)])}
                  className="px-1.5 disabled:opacity-50"
                >
                  −
                </button>
                {Math.round(zoom * 100)}%
                <button
                  type="button"
                  aria-label="Zoom in"
                  disabled={zoom === ZOOMS.at(-1)}
                  onClick={() =>
                    setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom as (typeof ZOOMS)[number]) + 1)])
                  }
                  className="px-1.5 disabled:opacity-50"
                >
                  +
                </button>
              </span>
              {goTo === undefined ? (
                <button type="button" className="label border-b border-ink text-ink" onClick={() => setGoTo("")}>
                  Go to page…
                </button>
              ) : (
                <form onSubmit={submitGoTo} className="flex items-center gap-2">
                  <input
                    autoFocus
                    aria-label={`Page, 1 to ${pages}`}
                    inputMode="numeric"
                    value={goTo}
                    onChange={(e) => setGoTo(e.target.value)}
                    onBlur={() => setGoTo(undefined)}
                    className="h-8 w-16 rounded-[var(--radius)] border border-ink-2 bg-paper text-center font-mono text-ink"
                  />
                </form>
              )}
            </div>
          </section>
          <div className="relative flex w-7 shrink-0 justify-center max-[1023px]:hidden">
            <span aria-hidden className="absolute inset-y-0 left-[13px] w-px bg-rule" />
            <button
              type="button"
              role="separator"
              aria-orientation="vertical"
              aria-label="Drag to share the room between the book and the board"
              aria-valuenow={boardPx}
              aria-valuemin={BOARD_PX.min}
              aria-valuemax={BOARD_PX.max}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={drag}
              onKeyDown={(e) => {
                // The board is on the right: the divider moving left widens it.
                if (e.key === "ArrowLeft") setBoardPx((w) => Math.min(BOARD_PX.max, w + 20));
                if (e.key === "ArrowRight") setBoardPx((w) => Math.max(BOARD_PX.min, w - 20));
              }}
              className="relative h-11 w-3.5 cursor-col-resize self-center rounded-[var(--radius)] border border-ink-2 bg-paper"
            />
          </div>
          <section
            aria-label="Your board"
            className="flex shrink-0 flex-col max-[1023px]:mx-auto max-[1023px]:w-full max-[1023px]:max-w-[32rem]"
            style={{ flexBasis: boardPx }}
          >
            <div className="flex flex-col">
              <StudyBoard
                analysisInHeader
                title={
                  two && spread.left && spread.right ? (
                    <span className="flex items-baseline gap-2" role="group" aria-label="The page the board goes with">
                      Board for page
                      {(["left", "right"] as const).map((side) => (
                        <button
                          key={side}
                          type="button"
                          aria-pressed={boardSide === side}
                          onClick={() => setBoardSide(side)}
                          className={`border-b ${boardSide === side ? "border-ink text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
                        >
                          {spread[side]}
                        </button>
                      ))}
                    </span>
                  ) : (
                    `Board for page ${boardPage}`
                  )
                }
                game={game}
                cursor={cursor}
                onShow={showBoard}
              />
              <div className="mt-2.5 grid grid-cols-[1fr_auto] gap-2">
                <Button variant="primary" onClick={savePosition}>
                  Save to page {boardPage}
                </Button>
                <Button onClick={() => showBoard(newGame(), 0)}>Clear</Button>
              </div>
              <div className="mt-4 flex items-baseline justify-between border-b-2 border-ink pb-1.5">
                <h2 className="font-masthead text-[length:var(--text-xl)] font-bold">Positions in this book</h2>
                <span className="label text-ink-2">{positions.length} saved</span>
              </div>
              {positions.length === 0 ? (
                <p className="py-3 font-body text-ink-2 italic">
                  Set up a diagram from the page on the board and save it; turning back to the page brings it back.
                </p>
              ) : (
                <ol className="max-h-[18rem] overflow-y-auto">
                  {positions.map((p, i) => (
                    <li
                      key={`${p.page}-${i}`}
                      className="grid grid-cols-[3.5rem_1fr_auto] items-baseline gap-2.5 border-b border-rule px-1.5 py-1.5"
                    >
                      <button
                        type="button"
                        className="text-left font-mono text-[length:var(--text-sm)] hover:underline"
                        onClick={() => {
                          settle(p.page);
                          showBoard(gameOf(p.pgn), p.ply);
                        }}
                      >
                        p. {p.page}
                      </button>
                      {editing === i ? (
                        <input
                          autoFocus
                          aria-label={`Note for the position on page ${p.page}`}
                          defaultValue={p.note}
                          maxLength={500}
                          placeholder={positionLabel(gameOf(p.pgn), p.ply)}
                          onBlur={(e) => {
                            editNote(i, e.target.value);
                            setEditing(undefined);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                          }}
                          className="min-w-0 border-b border-ink-2 bg-transparent font-body text-ink"
                        />
                      ) : (
                        <button
                          type="button"
                          className="min-w-0 truncate text-left font-body hover:underline"
                          onClick={() => {
                            settle(p.page);
                            showBoard(gameOf(p.pgn), p.ply);
                          }}
                          onDoubleClick={() => setEditing(i)}
                        >
                          {p.note || <span className="text-ink-2 italic">{positionLabel(gameOf(p.pgn), p.ply)}</span>}
                        </button>
                      )}
                      <span className="flex gap-1">
                        <button
                          type="button"
                          className="label text-ink-2 hover:text-ink"
                          onClick={() => setEditing(i)}
                          aria-label={`Write a note for the position on page ${p.page}`}
                        >
                          Note
                        </button>
                        <button
                          type="button"
                          className="inline-flex size-6 items-center justify-center text-ink-2 hover:text-ink"
                          onClick={() => removePosition(i)}
                          aria-label={`Remove the position on page ${p.page}`}
                        >
                          <X aria-hidden size={14} />
                        </button>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
