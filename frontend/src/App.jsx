import { lazy, Suspense } from "react";
import { ClockArrowUp, Eye, MapPinned } from "lucide-react";
import Header from "./components/layout/Header";
import JourneyForm from "./components/journey/JourneyForm";
import { useJourney } from "./hooks/useJourney";

const Dashboard = lazy(() => import("./components/dashboard/Dashboard"));

function Guide() {
  return <section className="guide" aria-label="Your journey analysis">
    <div><MapPinned/><span><b>Route checkpoints</b>See forecasts along your road route.</span></div>
    <div><Eye/><span><b>Visibility & air quality</b>Check conditions at estimated arrivals.</span></div>
    <div><ClockArrowUp/><span><b>Departure comparison</b>Compare up to five departure times.</span></div>
  </section>;
}

export default function App() {
  const journey = useJourney();
  return <>
    <Header/>
    <main>
      <div hidden={Boolean(journey.report)}>
        <div className="hero">
          <div className="wrap">
            <div className="eyebrow">Winter travel · India</div>
            <h1>Journey planner</h1>
            <p>Compare visibility forecasts along your route<br className="wide"/> and choose when to leave.</p>
          </div>
        </div>
        <div className="wrap form-wrap"><JourneyForm journey={journey}/><Guide/></div>
      </div>
      {journey.report && <Suspense fallback={<p className="wrap py-10" role="status">Opening journey report…</p>}>
        <Dashboard {...journey.report} edit={journey.reset}/>
      </Suspense>}
    </main>
    <footer className="wrap between"><span>WinterShield AI · Modelled forecasts only</span>
      <span>Location data by <a href="https://www.geonames.org/">GeoNames</a> via <a href="https://open-meteo.com/">Open-Meteo</a></span>
    </footer>
  </>;
}
