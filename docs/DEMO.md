# WinterShield AI in 80 seconds

[Open the live demo](https://wintershield-frontend.amplify.app/) and explore one question. **How does changing departure time affect forecast visibility on the same road?**

1. **Plan the trip · 20 seconds**
   Select **Panipat, Haryana** and **Chandigarh** from the suggestions. Choose a departure about three hours from now in IST with two hours of flexibility. Select **Analyze Journey**.
2. **Inspect a checkpoint · 20 seconds**
   Choose a marker between the two cities. Find its estimated arrival time and forecast visibility in the checkpoint list.
3. **Compare departures · 20 seconds**
   Switch to another window. Check the same checkpoint again, then compare the lowest visibility across the route. Complete windows rank by their minimum visibility first. Incomplete windows stay unranked.
4. **Check the explanation · 20 seconds**
   Select **Generate briefing** or ask “What regional US AQI values are available?” Compare the supporting evidence with the selected report. Check the source label to see whether Gemini or the report supplied the answer.

Google Gemini (`gemini-3.5-flash-lite`) is active. The optional Amazon Bedrock adapter is currently unavailable. If AI is unavailable, the map and comparison still work. If a provider limit interrupts the demo, explore the historical [desktop report](screenshots/report.png) or [mobile report](screenshots/mobile.png).

Forecasts can miss local fog. A higher-ranked window does not guarantee safe travel.

[How departures are ranked](JOURNEY_ENGINE.md) · [How the assistant uses tools](AGENTIC_AI.md) · [Hackathon submission](HACKATHON_SUBMISSION.md)
