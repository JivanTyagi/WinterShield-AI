import { useState } from "react";
import { ArrowRight, ArrowRightLeft, CalendarDays, CarFront, Clock3, LoaderCircle, Route } from "lucide-react";
import { departureIso, istFields } from "../../utils/format";
import LocationAutocomplete from "./LocationAutocomplete";

const blank = { text: "", city: null };

export default function JourneyForm({ journey }) {
  const [from, setFrom] = useState(blank);
  const [to, setTo] = useState(blank);
  const [when, setWhen] = useState(() => istFields((Math.floor(Date.now() / 3600000) + 3) * 3600000));
  const [flex, setFlex] = useState(2);
  const [validation, setValidation] = useState("");
  const { run, loading, reset, error, lastId } = journey;

  function submit(event) {
    event.preventDefault();
    if (loading) return;
    const origin = from.city;
    const destination = to.city;
    if (!origin || !destination) return setValidation("Select both cities from the search suggestions.");
    if (origin.latitude === destination.latitude && origin.longitude === destination.longitude) {
      return setValidation("Choose two different cities.");
    }
    try {
      const departureTime = departureIso(when.day, when.hour);
      setValidation("");
      run({ origin, destination, departureTime, flexibilityHours: flex, travelMode: "car" });
    } catch (err) {
      setValidation(err.message);
    }
  }

  function edit(update) {
    setValidation("");
    if (loading || error) reset();
    update();
  }

  return <form className="panel planner" onSubmit={submit} noValidate>
    <div className="between">
      <h2><Route />Journey details</h2>
      <span className="mode"><CarFront size={18}/> By car</span>
    </div>
    <div className="cities">
      <LocationAutocomplete label="Origin" value={from} onChange={v => edit(() => setFrom(v))} />
      <button className="swap" type="button" aria-label="Swap origin and destination"
        onClick={() => edit(() => { setFrom(to); setTo(from); })}><ArrowRightLeft size={18} /></button>
      <LocationAutocomplete label="Destination" value={to} onChange={v => edit(() => setTo(v))} />
    </div>
    <div className="schedule">
      <label>Departure date <span className="muted">(IST)</span>
        <span className="control"><CalendarDays size={18}/>
          <input type="date" min={istFields(Date.now()).day} max={istFields(Date.now() + 48 * 3600000).day}
            value={when.day} onChange={e => edit(() => setWhen({ ...when, day: e.target.value }))} />
        </span>
      </label>
      <label>Departure time <span className="muted">(IST)</span>
        <span className="control"><Clock3 size={18}/>
          <input type="time" value={when.hour} onChange={e => edit(() => setWhen({ ...when, hour: e.target.value }))}/>
        </span>
      </label>
      <fieldset><legend>Departure flexibility</legend>
        <div className="segments">{["Exact", "± 1 hr", "± 2 hrs"].map((text, i) =>
          <button type="button" key={text} aria-pressed={flex === i} onClick={() => edit(() => setFlex(i))}>{text}</button>
        )}</div>
      </fieldset>
      <button className="primary" disabled={loading} type="submit">
        {loading ? <><LoaderCircle className="spin"/>Analyzing…</> : <>Analyze Journey <ArrowRight size={19}/></>}
      </button>
    </div>
    {loading && <div role="status" className="notice between">Checking your route and forecasts…
      <button type="button" className="link" onClick={reset}>Cancel</button></div>}
    {(validation || error) && <p className="notice warning" role="alert">{validation || error}</p>}
    {lastId && !loading && <button type="button" className="link mt-4" onClick={() => {
      setValidation(""); run(null, lastId);
    }}>View last saved journey</button>}
  </form>;
}
