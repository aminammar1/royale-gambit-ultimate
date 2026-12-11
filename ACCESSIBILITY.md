# Accessibility

Royale Gambit Ultimate aims to be usable by everyone who plays chess, however they see, move or read. This page says what the app does today, what it does not do yet, and how to tell us about a barrier.

## What the app does

- **Keyboard.** The navigation, buttons, menus and forms are reached and used with the keyboard, with a visible focus outline. Ctrl+1 to Ctrl+8 open the sections, Ctrl+B narrows the side navigation, and the arrow keys step through the moves on the Analysis, Review and Play pages.
- **Screen readers.** Controls, icons and games have text names (a game in the Library reads as "won with White against …, Italian Game. Open in Analysis"), and status changes such as searches and imports are announced.
- **Reduced motion.** When the system asks for reduced motion, animations and transitions stop: pieces move without gliding, pages appear without fading.
- **Moving content can be stopped.** The rotating Hall of Champions pauses while the pointer or focus is on it, and has a Pause button.
- **Colour is never the only signal.** Mistakes are marked in red together with a sign or text (?, ??, "Blunder"), and every review class has its own sign.
- **Two editions.** Day and Night, chosen by hand or following the system, and twelve board themes, a high-contrast one among them.
- **Small windows.** The layout holds from a 768-pixel-wide window (a tablet) up to ultrawide screens.

## Known gaps

- **Moving pieces needs a pointer.** Pieces are moved with a mouse, touch or a pen; entering a move by keyboard (typing `e4` or choosing squares with the arrow keys) is not built yet.
- **The board is not described square by square** to screen readers; the move list and the engine's lines are.
- **No zoom shortcut.** Ctrl + and Ctrl − do not enlarge the app yet; the system's display scale does.
- **No formal audit yet.** The app has not been checked against WCAG 2.2 by an outside reviewer.

These are planned, keyboard move entry first.

## Report a barrier

Open an issue with the **Accessibility** form, or write to [ammar.mohamdamine@gmail.com](mailto:ammar.mohamdamine@gmail.com). Say which page, what you tried, what assistive technology you use (screen reader, magnifier, keyboard only, switch), and your system.
