//! Learn's YouTube mode: the official embed needs a page with a normal web origin, or YouTube
//! refuses it (error 153: the app's own page is `tauri://localhost`, which sends no referrer it
//! accepts). So the app serves one small page from 127.0.0.1 on a free port, the player page,
//! which holds the official IFrame Player API embed and talks to the app by postMessage. Nothing is
//! downloaded or extracted: the video plays in YouTube's own player, its branding and ads intact
//! (ADR-22). The page is the only thing served; any other path is a 404.

use std::time::Duration;

use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;
use tokio::io::AsyncWriteExt;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::OnceCell;

use crate::auth::loopback::{request_target, split};

pub const PLAYER_PATH: &str = "/player";

/// The player page. It takes the video id (`v`), a start in seconds (`t`) and the app's origin
/// (`origin`, the only one it answers and posts to) from its query.
const PAGE: &str = r#"<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Royale Gambit video</title>
<style>html,body,#player{margin:0;width:100%;height:100%;overflow:hidden;background:#0f0f0f}</style></head>
<body><div id="player"></div>
<script>
(() => {
  const q = new URLSearchParams(location.search);
  const parentOrigin = q.get("origin") || "";
  const id = /^[A-Za-z0-9_-]{11}$/.test(q.get("v") || "") ? q.get("v") : "";
  const start = Math.max(0, Math.floor(Number(q.get("t")) || 0));
  let player = null;
  const post = (m) => { if (parentOrigin) window.parent.postMessage(m, parentOrigin); };
  const report = () => {
    if (!player || !player.getCurrentTime) return;
    const d = player.getVideoData ? player.getVideoData() : {};
    post({ kind: "state", time: player.getCurrentTime(), duration: player.getDuration(),
      state: player.getPlayerState(), rate: player.getPlaybackRate(), rates: player.getAvailablePlaybackRates(),
      muted: player.isMuted(), volume: player.getVolume(), title: d.title || "", author: d.author || "",
      live: !!d.isLive });
  };
  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player("player", {
      videoId: id, width: "100%", height: "100%",
      // No start for 0: a live stream would open at the start of its replay, not at live.
      // YouTube's control bar is hidden (the app's controls sit under the video, ADR-22); captions
      // show when the video has them, and old pop-up annotations stay off.
      playerVars: Object.assign({ playsinline: 1, rel: 0, controls: 0, cc_load_policy: 1, iv_load_policy: 3,
        origin: location.origin }, start > 0 ? { start: start } : {}),
      events: {
        onReady: () => { post({ kind: "ready" }); report(); },
        onStateChange: report,
        onError: (e) => post({ kind: "error", code: e.data }),
      },
    });
    setInterval(report, 250);
  };
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent || e.origin !== parentOrigin || !player || !player.playVideo) return;
    const m = e.data || {};
    if (m.cmd === "play") player.playVideo();
    else if (m.cmd === "pause") player.pauseVideo();
    else if (m.cmd === "seek") player.seekTo(Math.max(0, Number(m.to) || 0), true);
    else if (m.cmd === "rate") player.setPlaybackRate(Number(m.rate) || 1);
    else if (m.cmd === "mute") player.mute();
    else if (m.cmd === "unmute") player.unMute();
    else if (m.cmd === "volume") player.setVolume(Math.min(100, Math.max(0, Number(m.volume) || 0)));
    report();
  });
})();
</script>
<script src="https://www.youtube.com/iframe_api"></script>
</body></html>
"#;

/// The page may run its own script and YouTube's, and frame YouTube; nothing else.
const PAGE_CSP: &str = "default-src 'none'; script-src 'unsafe-inline' https://www.youtube.com https://s.ytimg.com; \
     frame-src https://www.youtube.com; style-src 'unsafe-inline'; img-src https://i.ytimg.com data:";

/// The player page's server, started on first use and kept for the app's life.
#[derive(Default)]
pub struct VideoServer {
    port: OnceCell<u16>,
}

impl VideoServer {
    /// The player page's address, starting the server on first use.
    pub async fn url(&self) -> Result<String, String> {
        let port = self
            .port
            .get_or_try_init(|| async {
                let listener = TcpListener::bind(("127.0.0.1", 0))
                    .await
                    .map_err(|err| format!("could not open the video player page: {err}"))?;
                let port = listener.local_addr().map_err(|err| err.to_string())?.port();
                tauri::async_runtime::spawn(serve(listener));
                Ok::<u16, String>(port)
            })
            .await?;
        Ok(format!("http://127.0.0.1:{port}{PLAYER_PATH}"))
    }
}

async fn serve(listener: TcpListener) {
    while let Ok((stream, _)) = listener.accept().await {
        // One task per connection: a client that connects and never speaks holds no one up.
        tauri::async_runtime::spawn(answer(stream));
    }
}

async fn answer(mut stream: TcpStream) {
    let target = tokio::time::timeout(Duration::from_secs(10), request_target(&mut stream))
        .await
        .ok()
        .flatten();
    let found = target
        .as_deref()
        .and_then(split)
        .is_some_and(|(path, _)| path == PLAYER_PATH);
    let (status, body, csp) = if found {
        ("200 OK", PAGE, PAGE_CSP)
    } else {
        ("404 Not Found", "Nothing here.", "default-src 'none'")
    };
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n\
         Content-Security-Policy: {csp}\r\nReferrer-Policy: strict-origin-when-cross-origin\r\n\
         X-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes()).await;
    let _ = stream.shutdown().await;
}

/// A YouTube video id: eleven letters, digits, `-` or `_`.
pub fn is_video_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// The watch page of a video at `seconds`, the only address the app opens for a video.
pub fn watch_url(id: &str, seconds: u32) -> Option<String> {
    is_video_id(id).then(|| format!("https://www.youtube.com/watch?v={id}&t={seconds}s"))
}

#[tauri::command]
pub async fn video_player_url(server: State<'_, VideoServer>) -> Result<String, String> {
    server.url().await
}

/// Opens a video on YouTube in the system browser (the fallback when it will not embed). The web
/// layer has no opener of its own; this opens only a YouTube watch page built here.
#[tauri::command]
pub fn video_open(app: AppHandle, id: String, seconds: u32) -> Result<(), String> {
    let url = watch_url(&id, seconds).ok_or("not a YouTube video id")?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|err| format!("could not open the browser: {err}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::AsyncReadExt;

    async fn get(url: &str, path: &str) -> String {
        let base = url::Url::parse(url).expect("url");
        let mut stream = TcpStream::connect(("127.0.0.1", base.port().expect("port")))
            .await
            .expect("connect");
        let request = format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        stream.write_all(request.as_bytes()).await.expect("write");
        let mut out = String::new();
        stream.read_to_string(&mut out).await.expect("read");
        out
    }

    #[tokio::test]
    async fn serves_the_player_page_and_nothing_else() {
        let server = VideoServer::default();
        let url = server.url().await.expect("url");
        assert!(url.starts_with("http://127.0.0.1:") && url.ends_with(PLAYER_PATH));
        assert_eq!(
            server.url().await.expect("again"),
            url,
            "one server for the app's life"
        );
        let page = get(
            &url,
            "/player?v=dQw4w9WgXcQ&t=10&origin=tauri%3A%2F%2Flocalhost",
        )
        .await;
        assert!(page.starts_with("HTTP/1.1 200 OK"));
        assert!(page.contains("Content-Security-Policy: default-src 'none'; script-src"));
        assert!(page.contains("https://www.youtube.com/iframe_api"));
        for path in ["/", "/player/../etc/passwd", "/favicon.ico", "/playerx"] {
            assert!(get(&url, path).await.starts_with("HTTP/1.1 404"), "{path}");
        }
    }

    #[test]
    fn only_video_ids_make_a_watch_url() {
        assert_eq!(
            watch_url("dQw4w9WgXcQ", 42).as_deref(),
            Some("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s")
        );
        for bad in ["", "short", "dQw4w9WgXcQx", "dQw4w9WgX/Q", "a&b=c#dddd1"] {
            assert_eq!(watch_url(bad, 0), None, "{bad}");
        }
    }
}
