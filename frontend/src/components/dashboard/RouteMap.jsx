import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import { divIcon } from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPinned } from "lucide-react";
import { condition, km, number, stamp, visibility } from "../../utils/format";

function FitRoute({ line, latitude, longitude }) {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      map.fitBounds(line, { padding: [34, 34], maxZoom: 15, animate: false });
    });
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map, line]);
  useEffect(() => {
    if (map.getZoom() && !map.getBounds().contains([latitude, longitude])) {
      map.panTo([latitude, longitude], { animate: false });
    }
  }, [latitude, longitude, map]);
  return null;
}

export default function RouteMap({ geometry, points, selected, select, active }) {
  const [failed, setFailed] = useState(false);
  const markers = useRef([]);
  useEffect(() => {
    markers.current.forEach((marker, i) => {
      if (i !== selected) marker?.closePopup();
    });
  }, [selected]);
  const line = useMemo(() => geometry.coordinates.map(([x, y]) => [y, x]), [geometry]);
  const point = points[selected];
  const context = point.weatherContext;
  return <section className="panel map-panel">
    <div className="between"><h2><MapPinned/>Route forecast</h2><span className="small">{stamp(active.departureTimestamp)} IST</span></div>
    <MapContainer className="map" bounds={line} boundsOptions={{ padding: [34, 34], maxZoom: 15 }}
      scrollWheelZoom={false} zoomSnap={0.5} attributionControl={false} fadeAnimation={false}>
      <FitRoute line={line} latitude={point.latitude} longitude={point.longitude}/>
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19}
        errorTileUrl="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="
        eventHandlers={{ tileerror: () => setFailed(true) }}/>
      <Polyline positions={line} pathOptions={{ color: "#0369a1", weight: 5, opacity: 1 }}/>
      {points.map((p, i) => {
        const icon = divIcon({
          className: "marker" + (i === selected ? " chosen" : "") + (p.visibilityMeters == null ? " unknown" : ""),
          html: i === 0 ? "A" : i === points.length - 1 ? "B" : String(i + 1),
          iconSize: [28, 28],
        });
        const label = p.name + " · " + visibility(p.visibilityMeters);
        return <Marker key={p.checkpointId} ref={marker => { markers.current[i] = marker; }}
          position={[p.latitude, p.longitude]} icon={icon}
          title={label} alt={label} zIndexOffset={selected === i ? 1000 : 0}
          eventHandlers={{ click: () => select(i), popupopen: () => select(i) }}>
          <Popup>
            <b>{p.name} · {km(p.distanceFromOriginMeters)}</b><br/>
            Est. {stamp(p.estimatedArrival)} IST<br/>
            Visibility {visibility(p.visibilityMeters)} · US AQI {number(p.airQuality?.usAqi)}
          </Popup>
        </Marker>;
      })}
    </MapContainer>
    <div className="attribution">© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · © <a href="https://openrouteservice.org/">openrouteservice.org</a> by HeiGIT · Leaflet</div>
    {failed && <p role="status" className="small">Some map tiles are unavailable. Use the checkpoint table below.</p>}
    <div className="point-details" aria-live="polite">
      <div className="between"><b>{point.name} · {km(point.distanceFromOriginMeters)}</b><span>{point.dataStatus}</span></div>
      <p>Est. {stamp(point.estimatedArrival)} IST · {condition(context?.weatherCode)}</p>
      <div className="readings">
        <span>Visibility<b>{visibility(point.visibilityMeters)}</b></span>
        <span>Temperature<b>{number(context?.temperatureCelsius, " °C")}</b></span>
        <span>Humidity<b>{number(context?.relativeHumidity, "%")}</b></span>
        <span>US AQI<b>{number(point.airQuality?.usAqi)}</b></span>
      </div>
    </div>
    <p className="small mt-2">A · Origin　 B · Destination　 Grey · Unknown visibility</p>
  </section>;
}
