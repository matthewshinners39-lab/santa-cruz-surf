// Cloudflare Pages Function: GET /api/buoy
// NDBC doesn't let web pages read its data directly, so this fetches the latest
// water temperature from buoy 46236 (Monterey Canyon Outer) and returns it as JSON.
const SOURCE = "https://www.ndbc.noaa.gov/data/realtime2/46236.txt";
const MAX_AGE_HOURS = 6;

// Newest row with a water temperature, or null if there is none recent enough.
export function latestTemp(text, now) {
  const lines = text.split("\n");
  const col = lines[0].replace(/^#/, "").trim().split(/\s+/).indexOf("WTMP");
  if (col < 0) return null;
  for (const line of lines) {
    if (!line.trim() || line.startsWith("#")) continue;
    const v = line.trim().split(/\s+/);
    const c = parseFloat(v[col]);
    if (!Number.isFinite(c)) continue; // "MM" means missing
    const t = Date.UTC(+v[0], +v[1] - 1, +v[2], +v[3], +v[4]);
    if (now - t > MAX_AGE_HOURS * 36e5) return null;
    return { station: "46236", time: new Date(t).toISOString(), f: +(c * 9 / 5 + 32).toFixed(1) };
  }
  return null;
}

const reply = (body, status, maxAge) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": maxAge ? `public, max-age=${maxAge}` : "no-store" },
  });

export async function onRequestGet() {
  try {
    const r = await fetch(SOURCE, { cf: { cacheTtl: 900, cacheEverything: true } });
    if (!r.ok) return reply({ error: "buoy data unavailable" }, 502, 0);
    const reading = latestTemp(await r.text(), Date.now());
    return reading ? reply(reading, 200, 900) : reply({ error: "no recent buoy reading" }, 503, 0);
  } catch {
    return reply({ error: "buoy data unavailable" }, 502, 0);
  }
}
