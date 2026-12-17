# Learn (in the app, not a service)

The Path (a beginner course with practice puzzles), YouTube mode (a video or live stream beside a board) and Books (the player's own PDF beside a board). The first design had a Go `learn` service with lessons, progress and YouTube lesson files; it was never built (ADR-22 amended). Lessons ship with the app; progress, videos and books are kept on this computer. Videos need the internet, never the backend. Progress syncs across computers in v2.
Lives in: `apps/desktop/src/features/learn/` and the Rust core. Owns: no server data; local tables `learn_progress`, `learn_videos`, `learn_books`.
Milestones: M13 (the Path), M14 (YouTube mode and Books), v1.4.

```mermaid
flowchart LR
  classDef db fill:#E9E3D6,stroke:#57534A,color:#1B1A17
  classDef ext fill:#FFFFFF,stroke:#BDB5A6,stroke-dasharray:4 3,color:#57534A
  classDef cli fill:#1B1A17,stroke:#1B1A17,color:#F3EFE6
  subgraph UI["React · features/learn"]
    PATH["Path<br/>course/ · lessons · practice puzzles"]
    VID["Videos<br/>player controls · board · moments"]
    BOOK["Books<br/>pdf.js · page turn · board"]
  end
  subgraph CORE["Rust core"]
    SQL[("SQLite<br/>learn_progress · learn_videos · learn_books")]
    PP["video.rs<br/>player page on 127.0.0.1"]
    BK["books.rs<br/>file picker · drop · PDF bytes"]
  end
  YT["YouTube<br/>official embed"]
  PDF["the player's PDF"]
  PATH & VID & BOOK -->|"IPC"| SQL
  VID -->|"frames, postMessage"| PP
  PP -.->|"IFrame Player API"| YT
  BOOK -->|"book_bytes"| BK --> PDF
  class PATH,VID,BOOK,PP,BK cli
  class SQL db
  class YT,PDF ext
```

```mermaid
sequenceDiagram
  autonumber
  title Open a video
  participant V as Videos page
  participant R as Rust core
  participant P as Player page (127.0.0.1)
  participant Y as YouTube
  V->>R: video_player_url
  R-->>V: http://127.0.0.1:port/player
  V->>P: frame the page with the video id
  P->>Y: official embed (IFrame Player API)
  alt the owner refuses embeds or it fails
    P-->>V: error 101, 150, 153 ...
    V->>V: notice and Open on YouTube
  else plays
    P-->>V: time and state by postMessage
    V->>R: learn_video_save (place, board, moments)
  end
```
