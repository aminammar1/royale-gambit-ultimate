import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";

/** A board saved with a page of a book (src-tauri/src/db/books.rs). */
export type BookPosition = { page: number; note: string; pgn: string; ply: number };

/** A PDF the player opened from their own computer; the web layer never sees its path. */
export type Book = {
  id: number;
  /** The file's name. */
  name: string;
  /** The title the PDF gives; empty until it is read. */
  title: string;
  pages: number;
  /** The page left at, from 1. */
  page: number;
  positions: BookPosition[];
  updatedAt: number;
};

export const useBooks = create<{ loaded: boolean; books: Book[] }>(() => ({ loaded: false, books: [] }));

const keep = (b: Book) => useBooks.setState((s) => ({ books: [b, ...s.books.filter((x) => x.id !== b.id)] }));

/** Learn's Books, local only (v1.4): the store in SQLite, the file read by the Rust core (src-tauri/src/books.rs). */
export const booksDb = {
  load: async () => {
    try {
      useBooks.setState({ loaded: true, books: await invoke<Book[]>("learn_books_list") });
    } catch {
      useBooks.setState({ loaded: true });
    }
  },
  /** The system's file picker; the book chosen, or undefined when the picker was closed. */
  pick: async (): Promise<Book | undefined> => {
    const book = await invoke<Book | null>("book_pick");
    if (book) keep(book);
    return book ?? undefined;
  },
  /**
   * PDFs dropped on the window (src-tauri/src/books.rs): `dragging` while they hover, then the
   * books filed. The paths stay in the Rust core. Returns the unsubscribe.
   */
  onDrop: (on: {
    dragging: (pdf: boolean) => void;
    filed: (books: Book[]) => void;
    failed: (error: string) => void;
  }) => {
    const stops = [
      listen<boolean>("book-drag", (e) => on.dragging(e.payload)),
      listen("book-dropped", () => {
        invoke<Book[]>("book_take_dropped").then(
          (books) => {
            books.forEach(keep);
            on.filed(books);
          },
          (error: unknown) => on.failed(typeof error === "string" ? error : "The book could not be opened."),
        );
      }),
    ];
    return () => stops.forEach((stop) => void stop.then((f) => f()));
  },
  /** The book's bytes, read from where the picker found it. */
  bytes: async (id: number): Promise<Uint8Array> => new Uint8Array(await invoke<ArrayBuffer>("book_bytes", { id })),
  /** Local first: shown at once, written behind it. */
  save: (b: Omit<Book, "updatedAt">) => {
    const row = { ...b, updatedAt: Date.now() };
    keep(row);
    invoke("learn_book_save", { book: row }).catch((error: unknown) => console.warn("book was not saved", b.id, error));
  },
  /** Forgets the book here; the file stays where it is. */
  remove: (id: number) => {
    useBooks.setState((s) => ({ books: s.books.filter((x) => x.id !== id) }));
    invoke("learn_book_remove", { id }).catch((error: unknown) => console.warn("book was not removed", id, error));
  },
};
