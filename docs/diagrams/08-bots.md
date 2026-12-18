# Champion bots (in the app, not a service)

Ten world champions, each as a kid and at his peak, play on the app's own Stockfish, offline. The first design had a FastAPI `bots` service asking `analysis` for each move; it was never built (ADR-22). The roster and each champion's opening lines ship with the app; the strength, pace and draw rules are in `docs/ENGINE.md` (Champion bots) and the ratings in `docs/bots/champions.md`.
Lives in: `apps/desktop/src/features/bots/` and the Rust engine's `bot` slot. Owns: no server data; a bot game is saved in SQLite with the bot's id.
Milestone: M10 (v1.3).

```mermaid
flowchart LR
  classDef svc fill:#F3EFE6,stroke:#1B1A17,stroke-width:1.5px,color:#1B1A17
  classDef db fill:#E9E3D6,stroke:#57534A,color:#1B1A17
  classDef ext fill:#FFFFFF,stroke:#BDB5A6,stroke-dasharray:4 3,color:#57534A
  classDef cli fill:#1B1A17,stroke:#1B1A17,color:#F3EFE6
  subgraph UI["React · features/bots"]
    RO["roster.ts<br/>champions · ratings · opening lines"]
    MV["botMove.ts<br/>book move · engine request · pace · draw answer"]
    RO --> MV
  end
  subgraph CORE["Rust core"]
    SLOT["EngineManager<br/>bot slot · strength options"]
    SQL[("SQLite<br/>local_games + bot id")]
  end
  SF["Stockfish 19<br/>bundled"]
  MV -->|"engine_analyse, slot bot"| SLOT --> SF
  MV -->|"game_save"| SQL
  class RO,MV,SLOT cli
  class SQL db
  class SF ext
```

```mermaid
flowchart TB
  classDef svc fill:#F3EFE6,stroke:#1B1A17,stroke-width:1.5px,color:#1B1A17
  classDef mq fill:#E9E3D6,stroke:#9E2A2B,stroke-width:1.5px,color:#1B1A17
  A["The bot's turn<br/>game + clocks"] --> B{"Still in his opening lines?"}
  B -->|yes| C["Play a book move"]
  B -->|no| D["Search on the bot slot<br/>UCI_Elo, or Skill Level 0 + nodes"]
  D --> E["Weak kids only:<br/>now and then a random legal move"]
  C --> F["Wait like a human<br/>by the clock left"]
  E --> F
  F --> G["Play the move on the board"]
  class A,C,D,E,F,G svc
  class B mq
```
