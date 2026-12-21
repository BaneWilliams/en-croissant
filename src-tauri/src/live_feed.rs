//! Local receiver for an external live move feed.
//!
//! Listens on 127.0.0.1 (port 8766 by default, override with the
//! `ENCROISSANT_LIVE_PORT` environment variable) for `POST /move` requests
//! whose body is a JSON event such as:
//!
//! ```json
//! {"type": "move", "moves": ["e4", "e5", "Nf3"], ...}
//! ```
//!
//! Every accepted event is forwarded to the frontend as a `live-feed` event.
//! Fields other than `type` and `moves` are ignored.

use axum::{extract::Extension, http::StatusCode, routing::post, Router};
use serde::{Deserialize, Serialize};
use std::net::TcpListener;
use tauri::{AppHandle, Emitter};

pub const DEFAULT_PORT: u16 = 8766;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct LiveFeedEvent {
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub moves: Vec<String>,
}

pub fn parse_event(body: &str) -> Result<LiveFeedEvent, String> {
    let event: LiveFeedEvent = serde_json::from_str(body).map_err(|e| e.to_string())?;
    if event.moves.len() > 1000 {
        return Err("too many moves".into());
    }
    if event.moves.iter().any(|m| m.is_empty() || m.len() > 10) {
        return Err("malformed move".into());
    }
    Ok(event)
}

async fn receive(Extension(app): Extension<AppHandle>, body: String) -> StatusCode {
    match parse_event(&body) {
        Ok(event) => {
            if event.kind != "move" && event.kind != "reset" {
                // Unknown event types are accepted but not acted on.
                return StatusCode::OK;
            }
            match app.emit_to("main", "live-feed", event) {
                Ok(()) => StatusCode::OK,
                Err(err) => {
                    log::error!("Failed to forward live feed event: {err}");
                    StatusCode::INTERNAL_SERVER_ERROR
                }
            }
        }
        Err(err) => {
            log::warn!("Rejected live feed event: {err}");
            StatusCode::BAD_REQUEST
        }
    }
}

pub fn start_live_feed_server(app: AppHandle) {
    let port = std::env::var("ENCROISSANT_LIVE_PORT")
        .ok()
        .and_then(|p| p.parse::<u16>().ok())
        .unwrap_or(DEFAULT_PORT);

    let listener = match TcpListener::bind(("127.0.0.1", port)) {
        Ok(listener) => listener,
        Err(err) => {
            log::warn!("Live feed disabled: could not bind 127.0.0.1:{port}: {err}");
            return;
        }
    };

    let router = Router::new()
        .route("/move", post(receive))
        .layer(Extension(app));

    tauri::async_runtime::spawn(async move {
        match axum::Server::from_tcp(listener) {
            Ok(server) => {
                if let Err(err) = server.serve(router.into_make_service()).await {
                    log::error!("Live feed server stopped: {err}");
                }
            }
            Err(err) => log::error!("Could not start live feed server: {err}"),
        }
    });

    log::info!("Live feed listening on http://127.0.0.1:{port}/move");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_sample_events() {
        let e = parse_event(r#"{"type": "reset", "reason": "new-game", "game": "lichess:hQ9WG2H5", "moves": ["e4"], "time": 1797876591276}"#).unwrap();
        assert_eq!(e.kind, "reset");
        assert_eq!(e.moves, vec!["e4"]);
        let e = parse_event(r#"{"type": "move", "game": "lichess", "ply": 3, "color": "white", "san": "Nf3", "moves": ["e4", "e5", "Nf3"], "time": 1}"#).unwrap();
        assert_eq!(e.moves.len(), 3);
    }

    #[test]
    fn rejects_bad_input() {
        assert!(parse_event("not json").is_err());
        assert!(parse_event(r#"{"moves": ["e4"]}"#).is_err());
        assert!(parse_event(r#"{"type": "move", "moves": [""]}"#).is_err());
    }
}
