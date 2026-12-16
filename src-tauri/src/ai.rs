//! Bring-your-own-key AI calls. Keys live in the macOS Keychain; the webview
//! never sees them after they are saved.

use serde::{Deserialize, Serialize};
use serde_json::json;

const SERVICE: &str = "com.yutech.noota.ai";

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct ChatMessage {
    pub role: String,
    /// Plain string, or an array of parts (text / image_url) for vision.
    pub content: serde_json::Value,
}

fn entry(provider: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, provider).map_err(|e| e.to_string())
}

pub fn set_key(provider: &str, key: &str) -> Result<(), String> {
    entry(provider)?
        .set_password(key.trim())
        .map_err(|e| e.to_string())
}

pub fn has_key(provider: &str) -> bool {
    entry(provider)
        .and_then(|e| e.get_password().map_err(|e| e.to_string()))
        .map(|k| !k.is_empty())
        .unwrap_or(false)
}

pub fn delete_key(provider: &str) -> Result<(), String> {
    match entry(provider)?.delete_credential() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

fn read_key(provider: &str) -> Option<String> {
    entry(provider)
        .ok()
        .and_then(|e| e.get_password().ok())
        .filter(|k| !k.is_empty())
}

fn friendly_error(status: u16, body: &str) -> String {
    let detail = serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|v| {
            v.pointer("/error/message")
                .or_else(|| v.pointer("/message"))
                .and_then(|m| m.as_str().map(str::to_string))
        })
        .unwrap_or_else(|| body.chars().take(200).collect());
    match status {
        401 | 403 => format!("API key rejected ({status}). Check the key and provider. {detail}"),
        404 => format!("Server URL or model not found (404). {detail}"),
        429 => format!("Too many requests or quota exceeded (429). {detail}"),
        _ => format!("The provider returned error {status}. {detail}"),
    }
}

/// OpenAI-compatible `/chat/completions` call.
pub async fn chat(
    provider: &str,
    base_url: &str,
    model: &str,
    messages: Vec<ChatMessage>,
    needs_key: bool,
) -> Result<String, String> {
    let key = read_key(provider);
    if needs_key && key.is_none() {
        return Err("No API key saved for this provider.".into());
    }
    let base = base_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err("Server URL is empty.".into());
    }
    let url = format!("{base}/chat/completions");

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())?;

    let mut req = client.post(url).json(&json!({
        "model": model,
        "messages": messages,
        "temperature": 0.4,
        "stream": false,
    }));
    if let Some(k) = key {
        req = req.bearer_auth(k);
    }

    let res = req.send().await.map_err(|e| {
        if e.is_connect() {
            "Could not reach the server. Check the URL and your connection.".to_string()
        } else if e.is_timeout() {
            "The server took too long to reply.".to_string()
        } else {
            e.to_string()
        }
    })?;

    let status = res.status().as_u16();
    let body = res.text().await.map_err(|e| e.to_string())?;
    if !(200..300).contains(&status) {
        return Err(friendly_error(status, &body));
    }

    let value: serde_json::Value =
        serde_json::from_str(&body).map_err(|_| "Could not read the provider reply.".to_string())?;
    value
        .pointer("/choices/0/message/content")
        .and_then(|c| c.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "The provider sent no answer.".to_string())
}
