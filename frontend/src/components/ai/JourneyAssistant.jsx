import { useRef, useState, useEffect } from "react";
import { MessagesSquare, Send, BookOpen } from "lucide-react";
import { askJourney } from "../../services/api";
import { stamp } from "../../utils/format";
import "./assistant.css";

const sources = { bedrock: "Amazon Bedrock", gemini: "Google Gemini", "deterministic-fallback": "Report summary · no AI" };
const suggestions = [
  "Why is the preferred departure better?", "Which checkpoint has the lowest visibility?",
  "What if I leave an hour later?", "Is any forecast information missing?", "What about regional US AQI?",
];

function Briefing({ result }) {
  const info = result.sections;
  const difference = info.differenceMeters;
  const change = difference == null ? "Comparison unavailable" :
    difference === 0 ? "Same minimum" : Math.abs(difference) + (difference > 0 ? " m higher" : " m lower");
  return <>
    <p><b>{info.route}</b></p>
    {result.explanation && <p>{result.explanation}</p>}
    <dl className="brief-facts">
      <div><dt>Selected departure</dt><dd>{info.selected}</dd></div>
      <div><dt>Most favourable remaining visibility</dt><dd>{info.best}</dd></div>
      <div><dt>Minimum visibility vs selected</dt><dd>{change}</dd></div>
      <div><dt>Lowest forecast visibility</dt><dd>{info.lowest}</dd></div>
    </dl>
    <p>{info.coverage}</p>
    <small>Model forecasts can miss local changes. Travel times exclude live traffic.</small>
  </>;
}

function ResponseCard({ result }) {
  return <article className="reply">
    <strong>{result.answer && result.provider === "deterministic-fallback" ? "Journey assistant · no AI" : sources[result.provider]} · {stamp(result.activeDepartureTimestamp)} IST</strong>
    {result.sections ? <Briefing result={result}/> : <>
      <p>{result.summary || result.answer}</p>
      {!!result.evidence.length && <ul>{result.evidence.map(e => <li key={e.id}>{e.label}</li>)}</ul>}
    </>}
    {!!result.toolsUsed.length && <p className="small">Tools used · {result.toolsUsed.join(", ")}</p>}
    <details><summary>Forecast limitations</summary>{result.limitations.map(line => <p key={line}>{line}</p>)}</details>
  </article>;
}

// The parent keys this component by trip and window. Neither answers nor history cross windows.
export default function JourneyAssistant({ tripId, departure }) {
  const [briefing, setBriefing] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState(null);
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function send(question = "") {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setFailed(null);
    setBusy(question ? "Checking your question…" : "Preparing briefing…");
    const history = messages.slice(-4).flatMap(m => [
      { role: "user", content: m.question }, { role: "assistant", content: m.result.answer.slice(0, 1500) },
    ]);
    try {
      const result = await askJourney(tripId, departure, question, history, controller.signal);
      if (controller.signal.aborted) return;
      if (question) {
        setMessages(old => [...old, { question, result }].slice(-8));
        setDraft("");
      } else setBriefing(result);
    } catch (err) {
      if (!controller.signal.aborted) setFailed({ question, message: err.message });
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setBusy("");
      }
    }
  }

  return <section className="panel block-panel assistant" aria-label="Journey assistant">
    <div className="between">
      <div><h2><BookOpen/> AI Journey Briefing</h2>
        <p className="small">Selected departure · {stamp(departure)} IST</p></div>
      {(!briefing || briefing.provider === "deterministic-fallback") &&
        <button className="primary" disabled={!!busy} onClick={() => send()}>{briefing ? "Retry briefing" : "Generate briefing"}</button>}
    </div>
    {briefing && <ResponseCard result={briefing}/>}
    <details className="conversation">
      <summary><MessagesSquare size={19}/> Ask about this journey</summary>
      <p className="small">Only this window’s conversation is used. Avoid sharing personal details.</p>
      <div className="prompts">{suggestions.map(q =>
        <button key={q} disabled={!!busy} onClick={() => send(q)}>{q}</button>)}</div>
      <div aria-live="polite">{messages.map(({ question, result }, i) =>
        <div key={i}><p className="question">{question}</p><ResponseCard result={result}/></div>)}</div>
      <form onSubmit={e => { e.preventDefault(); if (draft.trim()) send(draft.trim()); }}>
        <input aria-label="Journey question" placeholder="Ask about your forecast…" maxLength={1000}
          value={draft} disabled={!!busy} onChange={e => setDraft(e.target.value)}/>
        <button className="primary" disabled={!!busy || !draft.trim()}><Send size={16}/>Send</button>
      </form>
      <button className="link" disabled={!!busy} onClick={() => {
        setMessages([]); setDraft(""); setFailed(null);
      }}>Clear conversation</button>
    </details>
    {busy && <p role="status">{busy}</p>}
    {failed && <p role="alert">{failed.message} <button className="link" onClick={() => send(failed.question)}>Retry</button></p>}
  </section>;
}
