import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

interface GeminiModel {
  name: string;
  displayName: string;
  description: string;
}
interface GeminiEvent {
  requestId: string;
  text: string;
  done: boolean;
  error: string | null;
}
interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}
interface AssistantPanelProps {
  selectedCode: string;
  onInsertCode: (code: string) => void;
}

const DEFAULT_MODELS = [
  { name: "models/gemini-2.5-flash", displayName: "Gemini 2.5 Flash", description: "Fast, capable model" },
  { name: "models/gemini-2.5-flash-lite", displayName: "Gemini 2.5 Flash-Lite", description: "Lightweight model" },
  { name: "models/gemini-2.0-flash", displayName: "Gemini 2.0 Flash", description: "Fast model" },
];

export function AssistantPanel({ selectedCode, onInsertCode }: AssistantPanelProps) {
  const [apiKey, setApiKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [models, setModels] = useState<GeminiModel[]>(DEFAULT_MODELS);
  const [model, setModel] = useState(DEFAULT_MODELS[0].name);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeRequest = useRef<string | null>(null);

  useEffect(() => {
    void invoke<boolean>("has_gemini_key").then(setHasKey).catch((error) => setNotice(String(error)));
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void listen<GeminiEvent>("gemini-stream", (event) => {
      const payload = event.payload;
      if (payload.requestId !== activeRequest.current) return;
      if (payload.text) {
        setMessages((current) => current.map((message) =>
          message.id === payload.requestId && message.role === "assistant"
            ? { ...message, text: message.text + payload.text }
            : message
        ));
      }
      if (payload.error) {
        setNotice(payload.error);
        setSending(false);
        activeRequest.current = null;
      } else if (payload.done) {
        setSending(false);
        activeRequest.current = null;
      }
    }).then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!hasKey) return;
    void invoke<GeminiModel[]>("list_gemini_models").then((available) => {
      if (available.length) {
        setModels(available);
        setModel((current) => available.some((item) => item.name === current) ? current : available[0].name);
      }
    }).catch((error) => setNotice(String(error)));
  }, [hasKey]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const saveKey = async () => {
    setSaving(true);
    setNotice("");
    try {
      await invoke("save_gemini_key", { apiKey });
      setApiKey("");
      setHasKey(true);
      setNotice("API key saved securely in Windows Credential Manager.");
    } catch (error) {
      setNotice(String(error));
    } finally {
      setSaving(false);
    }
  };

  const send = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || sending || !hasKey) return;
    const history = messages.slice(-16).map((message) => `${message.role === "user" ? "User" : "Assistant"}:\n${message.text}`).join("\n\n");
    const fullPrompt = history ? `${history}\n\nUser:\n${text}\n\nAssistant:` : text;
    const requestId = crypto.randomUUID();
    activeRequest.current = requestId;
    setSending(true);
    setNotice("");
    setInput("");
    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), role: "user", text },
      { id: requestId, role: "assistant", text: "" },
    ]);
    try {
      await invoke("gemini_chat", { requestId, model, prompt: fullPrompt });
    } catch (error) {
      setNotice(String(error));
      setSending(false);
      activeRequest.current = null;
    }
  };

  const askAboutSelection = (instruction: "explain" | "fix") => {
    if (!selectedCode.trim()) {
      setNotice("Select some code in the editor first, then return to the AI Assistant.");
      return;
    }
    const request = instruction === "explain"
      ? "Explain the following selected code clearly. Describe its behavior and important details.\n\n"
      : "Review the following selected code, identify bugs or risks, and provide a corrected replacement. Return the replacement code in a fenced code block.\n\n";
    void send(`${request}\n\`\`\`\n${selectedCode}\n\`\`\``);
  };

  const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant" && message.text.trim())?.text ?? "";
  const insertableCode = lastAssistant.match(/\x60{3}[^\n]*\n([\s\S]*?)\n\x60{3}/)?.[1] ?? "";

  return (
    <section className="assistant-panel">
      <header className="assistant-header">
        <div className="assistant-brand"><span>✧</span><div><strong>Studio AI</strong><small>GEMINI ASSISTANT</small></div></div>
        <div className={hasKey ? "assistant-connected" : "assistant-disconnected"}><i />{hasKey ? "CONNECTED" : "API KEY REQUIRED"}</div>
      </header>
      {!hasKey && (
        <div className="assistant-setup">
          <div className="assistant-setup-icon">✧</div>
          <h2>Connect Gemini</h2>
          <p>Your API key is stored locally in Windows Credential Manager. It is never written into project files.</p>
          <div className="assistant-key-row">
            <input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Paste your Gemini API key" autoComplete="off" />
            <button disabled={saving || !apiKey.trim()} onClick={() => void saveKey()}>{saving ? "Saving…" : "Save key"}</button>
          </div>
          <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">Get a Gemini API key ↗</a>
        </div>
      )}
      {hasKey && (
        <>
          <div className="assistant-model-row">
            <label htmlFor="gemini-model">MODEL</label>
            <select id="gemini-model" value={model} onChange={(event) => setModel(event.target.value)}>
              {models.map((item) => <option key={item.name} value={item.name}>{item.displayName}</option>)}
            </select>
            <button onClick={() => { setHasKey(false); setNotice("Enter a new key to replace the saved credential."); }}>Manage key</button>
          </div>
          <div className="assistant-quick-actions">
            <button disabled={!selectedCode.trim() || sending} onClick={() => askAboutSelection("explain")}>Explain selection</button>
            <button disabled={!selectedCode.trim() || sending} onClick={() => askAboutSelection("fix")}>Fix selected code</button>
            <button disabled={!insertableCode || sending} onClick={() => onInsertCode(insertableCode)}>Insert code at cursor</button>
          </div>
          <div className="assistant-messages" ref={scrollRef}>
            {messages.length === 0 && (
              <div className="assistant-welcome"><span>✧</span><h2>What are we building?</h2><p>Ask Gemini to write code, explain an API, debug an issue or plan your next feature.</p></div>
            )}
            {messages.map((message) => (
              <article className={`assistant-message assistant-message-${message.role}`} key={message.id}>
                <div className="assistant-message-role">{message.role === "user" ? "YOU" : "STUDIO AI"}</div>
                <div className="assistant-message-content">{message.text || (sending && message.role === "assistant" ? "Thinking…" : "")}</div>
              </article>
            ))}
          </div>
          <div className="assistant-composer">
            {selectedCode.trim() && <div className="assistant-selection-chip">▣ {selectedCode.split("\n").length} selected lines from editor</div>}
            <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } }} placeholder="Ask Gemini anything… (Enter to send)" rows={3} />
            <div className="assistant-composer-footer"><span>Gemini API · Shift+Enter for newline</span><button disabled={sending || !input.trim()} onClick={() => void send()}>{sending ? "Generating…" : "Send ↗"}</button></div>
          </div>
        </>
      )}
      {notice && <div className="assistant-notice">{notice}</div>}
    </section>
  );
}
