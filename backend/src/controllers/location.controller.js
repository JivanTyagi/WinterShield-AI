import { withinDeadline } from "../middleware/deadline.js";

const resultLimit = 5;

export function getLocations(geocode) {
  return async (req, res) => {
    const { value: matches, metadata } = await withinDeadline(req,
      () => geocode(res.locals.query.q, resultLimit));
    res.locals.provider = metadata.provider;
    res.locals.cacheStatus = metadata.cacheStatus;
    res.set("X-Cache", metadata.cacheStatus);
    const data = matches.filter(place => place.country === "India").slice(0, resultLimit);
    res.json({ success: true, data });
  };
}
