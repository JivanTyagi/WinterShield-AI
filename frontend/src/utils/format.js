const zone = "Asia/Kolkata";
const dateOptions = { timeZone: zone, day: "numeric", month: "short" };
const timeOptions = { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true };
const formatter = options => {
  const format = new Intl.DateTimeFormat("en-US", options);
  return value => value && Number.isFinite(Date.parse(value)) ? format.format(new Date(value)) : "Unavailable";
};
export const time = formatter(timeOptions);
export const date = formatter(dateOptions);
export const stamp = formatter({ ...dateOptions, ...timeOptions });
export const number = (value, unit = "") => Number.isFinite(value)
  ? Number(value.toFixed(1)) + unit : "Unavailable";
export const km = meters => number(meters / 1000, " km");
export const visibility = meters => Number.isFinite(meters)
  ? meters < 1000 ? Math.round(meters) + " m" : Number((meters / 1000).toFixed(2)) + " km"
  : "Unavailable";

export function duration(seconds) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return "<1 min";
  return [minutes >= 60 && Math.floor(minutes / 60) + "h", minutes % 60 && minutes % 60 + "m"]
    .filter(Boolean).join(" ");
}

export function istFields(ms) {
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const parts = Object.fromEntries(format.formatToParts(ms).map(p => [p.type, p.value]));
  return { day: [parts.year, parts.month, parts.day].join("-"), hour: parts.hour + ":" + parts.minute };
}

export function departureIso(day, hour, now = Date.now()) {
  // IST stays at UTC+05:30 throughout the year, regardless of device settings.
  const ms = Date.parse(day + "T" + hour + ":00+05:30");
  if (!Number.isFinite(ms)) throw new Error("Choose a departure date and time in IST.");
  if (ms < now) throw new Error("Choose a future departure in IST.");
  if (ms > now + 48 * 3600000) throw new Error("Choose a departure within the next 48 hours.");
  return new Date(ms).toISOString();
}

export function condition(code) {
  const groups = [
    [[0], "Clear sky"], [[1, 2], "Partly cloudy"], [[3], "Overcast"], [[45, 48], "Fog"],
    [[51, 53, 55], "Drizzle"], [[56, 57, 66, 67], "Freezing precipitation"],
    [[61, 63, 65, 80, 81, 82], "Rain"], [[71, 73, 75, 77, 85, 86], "Snow"],
    [[95, 96, 99], "Thunderstorm"],
  ];
  return groups.find(([codes]) => codes.includes(code))?.[1] ?? number(code, " WMO");
}
