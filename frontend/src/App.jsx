import { useEffect, useState } from "react";

async function checkBackend() {
  try {
    const response = await fetch("/api/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });

    if (response.status === 404) return "Health endpoint pending";
    if (!response.ok) return "Unavailable";

    const data = await response.json();
    return data.status === "ok" ? "Connected" : "Unexpected response";
  } catch {
    return "Unavailable";
  }
}

export default function App() {
  const [status, setStatus] = useState("Checking…");

  useEffect(() => {
    checkBackend().then(setStatus);
  }, []);

  async function retry() {
    setStatus("Checking…");
    setStatus(await checkBackend());
  }

  return (
    <main className="relative isolate flex min-h-svh flex-col items-center px-5 pt-[12svh] text-center text-[#102f4a]">
      <img className="absolute inset-x-0 bottom-0 -z-10 h-[47svh] w-full object-cover object-bottom"
        src="/mountains.svg" alt="" />
      <svg width="62" height="68" viewBox="0 0 62 68" aria-hidden="true">
        <path fill="#12577a" d="M31 1 59 11v19q0 23-28 37Q3 53 3 30V11Z" />
        <g stroke="white" strokeWidth="3" strokeLinecap="round" fill="none">
          {[0, 60, 120, 180, 240, 300].map(angle => (
            <path key={angle} transform={`rotate(${angle} 31 32)`}
              d="M31 32V13m-5 5 5 5 5-5" />
          ))}
        </g>
      </svg>
      <h1 className="mt-5 text-[clamp(2rem,8vw,5rem)] font-bold leading-tight tracking-[-0.055em]">
        WinterShield <span className="text-[#147597]">AI</span>
      </h1>
      <p className="mt-3 max-w-lg text-base leading-relaxed text-[#36556b] sm:text-xl">
        Plan winter road trips across India with weather and visibility forecasts timed to your journey.
      </p>
      <div className="mt-7 mb-[40svh] flex items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 px-4 py-2 text-sm shadow-sm">
        <span className="dot" data-status={status} />
        <span role="status">Backend · {status}</span>
        <button onClick={retry} disabled={status === "Checking…"} aria-label="Check backend again"
          className="cursor-pointer rounded-full p-1.5 text-sky-800 hover:bg-sky-100 disabled:opacity-40">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 11a8 8 0 1 0-2 7M20 5v6h-6" />
          </svg>
        </button>
      </div>
    </main>
  );
}
