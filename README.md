# Santa Cruz surf, live

A map of twelve Santa Cruz surf breaks with live swell, wind and tide. It is a plain static site: `index.html`, `about.html` and `privacy.html`. It is hosted on Cloudflare Pages (project `santacruzsurfmap`), which publishes every push to `main`. Any static host can serve it, but the buoy reading needs Cloudflare; without it the page shows the Monterey gauge only.

## Data
Each time the page opens, the visitor's browser downloads the latest data directly. No account or API key is needed. All live data is US government data, which may be used commercially.

| Data | Source |
|---|---|
| Swell, wind, air temperature, cloud, weather | National Weather Service grid (`api.weather.gov/gridpoints/MTR/…`), one open-water cell per break |
| High and low tides | NOAA CO-OPS stations 9413745 (Santa Cruz) and 9413450 (Monterey) |
| Measured water temperature | NDBC buoy 46236 through `functions/api/buoy.js`, and NOAA CO-OPS 9413450, Monterey harbor |
| Marine forecast text | National Weather Service zones PZZ535 and PZZ565 |

- **Range:** the timeline ends where the swell forecast ends, usually about five days ahead. Swell comes in steps of about 1 ft and 6 hours.
- **Caching:** results are kept in the browser for 30 minutes. After that an open page offers an Update button; it never reloads by itself.
- **Missing feeds:** if one break's grid cell fails, the nearest break's forecast is used and the footer says so. If most cells or the Santa Cruz tides fail, the page shows a "Try again" message. Water temperature and the marine text are optional.
- **NWS rules:** don't present the site's own ratings as official, and don't imply NOAA/NWS endorsement.

## Sponsors and ads
Edit the settings at the top of the script in `build/template.html`, then rebuild.

- `SPONSORS`: one entry per sponsor. `where` is a list of `'map'` and/or beach ids such as `'cowells'`. Cards are always labelled "Sponsored".
- `CONTACT`: public email for the "Advertise here" link. Blank hides the link.
- `ADS`: AdSense client and slot ids. Blank keeps ads off. Before switching ads on, update `privacy.html` and add `ads.txt`.

## Rebuilding
```bash
cd ~/Downloads/santa-cruz-surf/build && python3 -I live.py template.html geo.json ../index.html
```

`geo.py` rebuilds `geo.json` from the saved OpenStreetMap downloads (`chains.json`, `osm.json`, `osm2.json`). It writes the new file one folder up, so move it back into `build/` afterwards.

Coastline and landmarks © OpenStreetMap contributors.
