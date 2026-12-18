import { useEffect, useRef, useState } from "react";
import { BookOpen, Snowflake, X } from "lucide-react";
import { health } from "../../services/api";

export default function Header() {
  const dialog = useRef(null);
  const [status, setStatus] = useState("Connecting");
  useEffect(() => {
    const controller = new AbortController();
    health(controller.signal).then(() => setStatus("Online")).catch(() => {
      if (!controller.signal.aborted) setStatus("Offline");
    });
    return () => controller.abort();
  }, []);
  return <header>
    <div className="wrap between">
      <div className="brand"><span className="shield"><Snowflake size={23}/></span>WinterShield <span>AI</span></div>
      <div className="tools">
        <span className="connection" data-state={status}>{status}</span>
        <button onClick={() => dialog.current.showModal()}><BookOpen size={17}/>Methodology</button>
      </div>
    </div>
    <dialog ref={dialog} aria-labelledby="method-title">
      <div className="between"><h2 id="method-title">How forecasts are compared</h2>
        <button aria-label="Close methodology" onClick={() => dialog.current.close()}><X/></button></div>
      <p>Choose two Indian cities up to 500 km and eight estimated driving hours apart. Depart within the next 48 hours, in Indian Standard Time.</p>
      <p>We sample the driving route about every 25 km, capped at 12 points. Each estimated arrival uses route timing or distance progress. We use the exact hourly visibility or the lower of the two surrounding hours.</p>
      <p>Only departures with complete visibility coverage are ranked. Higher minimum visibility comes first, then higher distance-weighted average, proximity to your requested time and finally earlier departure.</p>
      <p>Air quality stays separate. Forecasts can miss local fog. No live traffic or guarantee of road safety is provided.</p>
    </dialog>
  </header>;
}
