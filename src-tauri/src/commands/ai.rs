use futures_util::StreamExt;
use keyring::Entry;
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

const KEYRING_SERVICE: &str = "Studio.IDE";
const KEYRING_USER: &str = "gemini-api-key";
const GEMINI_BASE: &str = "https://generativelanguage.googleapis.com/v1beta";

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GeminiModel {
    pub name: String,
    pub display_name: String,
    pub description: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct GeminiStreamEvent {
    request_id: String,
    text: String,
    done: bool,
    error: Option<String>,
}

fn credential_entry() -> Result<Entry, String> {
    Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(|error| format!("Could not access the Windows credential vault: {error}"))
}

fn read_api_key() -> Result<String, String> {
    credential_entry()?
        .get_password()
        .map_err(|_| "Gemini API key is not configured. Open AI Assistant settings to add it.".to_string())
}

#[tauri::command]
pub fn save_gemini_key(api_key: String) -> Result<(), String> {
    let value = api_key.trim();
    if value.len() < 20 || value.chars().any(char::is_whitespace) {
        return Err("Enter a valid Gemini API key.".into());
    }
    credential_entry()?
        .set_password(value)
        .map_err(|error| format!("Could not save the API key in Windows Credential Manager: {error}"))
}

#[tauri::command]
pub fn has_gemini_key() -> bool {
    read_api_key().is_ok()
}

#[tauri::command]
pub async fn list_gemini_models() -> Result<Vec<GeminiModel>, String> {
    let api_key = read_api_key()?;
    let response = reqwest::Client::new()
        .get(format!("{GEMINI_BASE}/models"))
        .query(&[("key", api_key.as_str())])
        .send()
        .await
        .map_err(|error| format!("Could not contact Gemini: {error}"))?;
    let status = response.status();
    let body: Value = response.json().await.map_err(|error| format!("Invalid Gemini model response: {error}"))?;
    if !status.is_success() {
        return Err(body["error"]["message"].as_str().unwrap_or("Gemini rejected the model request.").to_string());
    }

    let mut models = body["models"].as_array().cloned().unwrap_or_default()
        .into_iter()
        .filter_map(|model| {
            let supports_generate = model["supportedGenerationMethods"].as_array()
                .map(|methods| methods.iter().any(|method| method.as_str() == Some("streamGenerateContent") || method.as_str() == Some("generateContent")))
                .unwrap_or(false);
            if !supports_generate { return None; }
            Some(GeminiModel {
                name: model["name"].as_str()?.to_string(),
                display_name: model["displayName"].as_str().unwrap_or("Gemini model").to_string(),
                description: model["description"].as_str().unwrap_or("").to_string(),
            })
        })
        .collect::<Vec<_>>();
    models.sort_by(|a, b| a.display_name.cmp(&b.display_name));
    Ok(models)
}

fn text_from_chunk(value: &Value) -> String {
    value["candidates"].as_array()
        .into_iter()
        .flatten()
        .filter_map(|candidate| candidate["content"]["parts"].as_array())
        .flatten()
        .filter_map(|part| part["text"].as_str())
        .collect::<Vec<_>>()
        .join("")
}

fn emit_stream(app: &AppHandle, request_id: &str, text: String, done: bool, error: Option<String>) {
    let _ = app.emit(
        "gemini-stream",
        GeminiStreamEvent {
            request_id: request_id.to_string(),
            text,
            done,
            error,
        },
    );
}

#[tauri::command]
pub async fn gemini_chat(
    app: AppHandle,
    request_id: String,
    model: String,
    prompt: String,
) -> Result<(), String> {
    if prompt.trim().is_empty() {
        return Err("Message cannot be empty.".into());
    }
    let api_key = read_api_key()?;
    let model_name = model.trim().trim_start_matches("models/");
    if model_name.is_empty() || model_name.contains('/') || model_name.contains('?') {
        return Err("Invalid Gemini model identifier.".into());
    }

    let body = json!({
        "contents": [{
            "role": "user",
            "parts": [{ "text": prompt }]
        }],
        "generationConfig": {
            "temperature": 0.35,
            "maxOutputTokens": 8192
        }
    });

    let response = reqwest::Client::new()
        .post(format!("{GEMINI_BASE}/models/{model_name}:streamGenerateContent"))
        .query(&[("alt", "sse"), ("key", api_key.as_str())])
        .json(&body)
        .send()
        .await
        .map_err(|error| format!("Gemini request failed: {error}"))?;

    let status = response.status();
    if !status.is_success() {
        let detail = response.text().await.unwrap_or_default();
        let message = serde_json::from_str::<Value>(&detail)
            .ok()
            .and_then(|value| value["error"]["message"].as_str().map(str::to_string))
            .unwrap_or_else(|| format!("Gemini returned HTTP {status}."));
        emit_stream(&app, &request_id, String::new(), true, Some(message.clone()));
        return Err(message);
    }

    let mut stream = response.bytes_stream();
    let mut pending = String::new();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|error| {
            let message = format!("Gemini stream interrupted: {error}");
            emit_stream(&app, &request_id, String::new(), true, Some(message.clone()));
            message
        })?;
        pending.push_str(&String::from_utf8_lossy(&bytes));

        while let Some(newline) = pending.find(char::from(10)) {
            let mut line = pending.drain(..=newline).collect::<String>();
            line = line.trim().to_string();
            if let Some(data) = line.strip_prefix("data:") {
                let data = data.trim();
                if data.is_empty() || data == "[DONE]" { continue; }
                if let Ok(value) = serde_json::from_str::<Value>(data) {
                    let text = text_from_chunk(&value);
                    if !text.is_empty() {
                        emit_stream(&app, &request_id, text, false, None);
                    }
                    if let Some(message) = value["error"]["message"].as_str() {
                        emit_stream(&app, &request_id, String::new(), true, Some(message.to_string()));
                        return Err(message.to_string());
                    }
                }
            }
        }
    }
    if !pending.trim().is_empty() {
        if let Some(data) = pending.trim().strip_prefix("data:") {
            if let Ok(value) = serde_json::from_str::<Value>(data.trim()) {
                let text = text_from_chunk(&value);
                if !text.is_empty() {
                    emit_stream(&app, &request_id, text, false, None);
                }
            }
        }
    }
    emit_stream(&app, &request_id, String::new(), true, None);
    Ok(())
}
