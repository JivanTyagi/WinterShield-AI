import { useEffect, useId, useState } from "react";
import { CircleDot, MapPin, X } from "lucide-react";
import { searchCities } from "../../services/api";

export default function LocationAutocomplete({ label, value, onChange }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  const [matches, setMatches] = useState([]);
  const [message, setMessage] = useState("");
  const query = value.text.trim();
  const expanded = open && !value.city && query.length >= 2;
  const Icon = label === "Origin" ? CircleDot : MapPin;

  useEffect(() => {
    setIndex(-1);
    setMatches([]);
    if (!expanded) return;
    const controller = new AbortController();
    setMessage("Searching India…");
    const timer = setTimeout(async () => {
      try {
        const cities = await searchCities(query, controller.signal);
        if (controller.signal.aborted) return;
        setMatches(cities);
        setMessage(cities.length ? "" : "No matches in India. Try another city.");
      } catch (err) {
        if (!controller.signal.aborted) setMessage(err.message);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [expanded, query]);

  function select(city) {
    onChange({ text: [city.name, city.state].filter(Boolean).join(", "), city });
    setOpen(false);
  }

  function keydown(event) {
    if (event.key === "Escape") setOpen(false);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (matches.length) {
        setIndex(i => event.key === "ArrowDown" ? (i + 1) % matches.length : i <= 0 ? matches.length - 1 : i - 1);
      }
    }
    if (event.key === "Enter" && expanded) {
      event.preventDefault();
      if (matches[index]) select(matches[index]);
    }
  }

  return <div className="city">
    <label htmlFor={id}>{label}</label>
    <div className="control">
      <Icon size={19} />
      <input id={id} role="combobox" aria-autocomplete="list" autoComplete="off"
        aria-expanded={expanded} aria-controls={expanded ? id + "-list" : undefined}
        aria-activedescendant={expanded && index >= 0 ? id + index : undefined}
        placeholder={label === "Origin" ? "Starting city" : "Destination city"}
        value={value.text} maxLength={100} onKeyDown={keydown}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onChange={e => { onChange({ text: e.target.value, city: null }); setOpen(true); }} />
      {value.text && <button type="button" aria-label={"Clear " + label} className="clear"
        onClick={() => { onChange({ text: "", city: null }); document.getElementById(id).focus(); }}>
        <X size={16} />
      </button>}
    </div>
    {expanded && <div className="suggestions">
      {message && <p role="status">{message}</p>}
      <ul id={id + "-list"} role="listbox" aria-label={label + " suggestions"}>
        {matches.map((city, i) => <li key={city.id} role="option" id={id + i} aria-selected={i === index}
          onMouseDown={e => e.preventDefault()} onClick={() => select(city)}>
          <MapPin size={17} /><span><b>{city.name}</b> {[city.state, city.country].filter(Boolean).join(", ")}</span>
        </li>)}
      </ul>
    </div>}
  </div>;
}
