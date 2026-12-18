import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter, RouterProvider } from "react-router";
import { LibraryPage } from "./features/library/LibraryPage";
import { AnalysisPage } from "./features/analysis/AnalysisPage";
import { ChampionsPage } from "./features/bots/ChampionsPage";
import { PlayPage } from "./features/play/PlayPage";
import { ReviewPage } from "./features/review/ReviewPage";
import { ProfilePage } from "./features/profile/ProfilePage";
import { DailyCalendarPage } from "./features/puzzles/DailyCalendarPage";
import { LessonRoute } from "./features/learn/LessonPage";
import { PathPage } from "./features/learn/PathPage";
import { BookRoute } from "./features/learn/books/BookPage";
import { VideoRoute } from "./features/learn/videos/VideoPage";
import { LevelsPage } from "./features/puzzles/LevelsPage";
import { PuzzlesHub } from "./features/puzzles/PuzzlesHub";
import { PuzzlesPage } from "./features/puzzles/PuzzlesPage";
import { RunPage } from "./features/puzzles/RunPage";
import { ThemesPage } from "./features/puzzles/ThemesPage";
import { BoardSettingsPage } from "./features/settings/BoardSettingsPage";
import { AppShell, OnboardingShell } from "./app/AppShell";
import { Root } from "./app/Root";
import { SECTIONS } from "./app/sections";
import { HomePage } from "./features/home/HomePage";
import { SectionPage } from "./features/sections/SectionPage";
import { SignInPage } from "./features/signin/SignInPage";
import { CoachSettingsPage } from "./features/settings/CoachSettingsPage";
import { SettingsPage } from "./features/settings/SettingsPage";
import { CoachStepPage } from "./features/welcome/CoachStepPage";
import { KeepYourCardPage } from "./features/welcome/KeepYourCardPage";
import { WelcomePage } from "./features/welcome/WelcomePage";
import "./styles/global.css";

const pages = SECTIONS.filter((s) => s.opensIn).map((s) => ({ path: s.path, element: <SectionPage section={s} /> }));

const router = createHashRouter([
  {
    element: <Root />,
    children: [
      {
        element: <OnboardingShell />,
        children: [
          { path: "/sign-in", element: <SignInPage /> },
          { path: "/welcome", element: <WelcomePage /> },
          { path: "/welcome/coach", element: <CoachStepPage /> },
          { path: "/welcome/keep", element: <KeepYourCardPage /> },
        ],
      },
      {
        element: <AppShell />,
        children: [
          { path: "/", element: <HomePage /> },
          { path: "/play", element: <PlayPage /> },
          { path: "/champions", element: <ChampionsPage /> },
          { path: "/analyze", element: <AnalysisPage /> },
          { path: "/review", element: <ReviewPage /> },
          { path: "/puzzles", element: <PuzzlesHub /> },
          { path: "/puzzles/solve", element: <PuzzlesPage /> },
          { path: "/puzzles/storm", element: <RunPage key="storm" mode="storm" /> },
          { path: "/puzzles/rush", element: <RunPage key="rush" mode="rush" /> },
          { path: "/puzzles/themes", element: <ThemesPage /> },
          { path: "/puzzles/levels", element: <LevelsPage /> },
          { path: "/puzzles/daily", element: <DailyCalendarPage /> },
          { path: "/learn", element: <PathPage /> },
          { path: "/learn/lesson/:id", element: <LessonRoute /> },
          { path: "/learn/videos", element: <VideoRoute /> },
          { path: "/learn/videos/:id", element: <VideoRoute /> },
          { path: "/learn/books", element: <BookRoute /> },
          { path: "/learn/books/:id", element: <BookRoute /> },
          { path: "/profile", element: <ProfilePage /> },
          { path: "/library", element: <LibraryPage tab="mine" /> },
          { path: "/library/databases", element: <LibraryPage tab="databases" /> },
          { path: "/library/players", element: <LibraryPage tab="players" /> },
          { path: "/settings", element: <SettingsPage /> },
          { path: "/settings/board", element: <BoardSettingsPage /> },
          { path: "/settings/coach", element: <CoachSettingsPage /> },
          ...pages,
        ],
      },
    ],
  },
]);

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
