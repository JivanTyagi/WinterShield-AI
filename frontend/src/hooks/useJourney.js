import { useEffect, useRef, useState } from "react";
import { getTrip } from "../services/api";

const sessionKey = "wintershield.lastTrip";
function savedId() {
  try { return sessionStorage.getItem(sessionKey); } catch { return null; }
}

export function useJourney() {
  const [lastId, setLastId] = useState(savedId);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);

  function reset() {
    pending.current?.abort();
    pending.current = null;
    setError("");
    setLoading(false);
    setReport(null);
  }

  async function run(body, id) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError("");
    try {
      const data = await getTrip(body, controller.signal, id);
      if (controller.signal.aborted) return;
      setReport({ data, snapshot: Boolean(id) });
      setLastId(data.tripId);
      try { sessionStorage.setItem(sessionKey, data.tripId); } catch { /* Storage is optional. */ }
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setLoading(false);
      }
    }
  }
  return { lastId, report, loading, error, run, reset };
}
