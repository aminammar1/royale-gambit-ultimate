fn main() {
    // RG_GATEWAY_URL at build time becomes the app's server (src/auth/gateway.rs). The web layer
    // calls that server itself, so a build whose CSP leaves it out would fail every request:
    // stop the build instead.
    println!("cargo:rerun-if-env-changed=RG_GATEWAY_URL");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    if let Ok(url) = std::env::var("RG_GATEWAY_URL") {
        let origin = url.trim_end_matches('/');
        assert!(
            origin.starts_with("https://") || origin.starts_with("http://"),
            "RG_GATEWAY_URL={url} must start with https:// or http://"
        );
        let conf = std::fs::read_to_string("tauri.conf.json").unwrap_or_default();
        let listed = conf
            .split("connect-src")
            .nth(1)
            // The directive ends at the next `;`, or at the JSON string's closing quote.
            .and_then(|rest| rest.split([';', '"']).next())
            .is_some_and(|sources| sources.split_whitespace().any(|s| s == origin));
        assert!(
            listed,
            "RG_GATEWAY_URL={url} is not in the CSP connect-src of tauri.conf.json; add {origin} there"
        );
    }
    tauri_build::build()
}
