import { analyzeJourney } from "../src/engine/journeyOrchestrator.js";
import { input, options } from "./fixtures/journey.js";
import { printJourney } from "./print-journey.js";

console.log("DEMO FIXTURE DATA | Synthetic route and forecasts");
printJourney(await analyzeJourney(input, options));
