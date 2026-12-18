const resultLimit = 5;

export function getLocations(geocode) {
  return async (req, res) => {
    const matches = await geocode(res.locals.query.q, resultLimit);
    const data = matches.filter(place => place.country === "India").slice(0, resultLimit);
    res.json({ success: true, data });
  };
}
