# Santa Cruz surf, live

`index.html` is the whole site in one file. Open it in a browser, or upload it to any static host such as GitHub Pages, Netlify Drop or Cloudflare Pages.

## How it stays live
Each time the page opens, the visitor's browser downloads the latest data directly. No server, account or API key is needed.

| Data | Source |
|---|---|
| Swell, combined seas, sea temperature (12 breaks, 7 days hourly) | Open-Meteo Marine API |
| Wind, air temperature, cloud, weather, sunrise and sunset, UV (3 areas) | Open-Meteo Forecast API |
| High and low tides | NOAA CO-OPS stations 9413745 (Santa Cruz) and 9413450 (Monterey) |
| Measured water temperature | NOAA CO-OPS 9413450 |
| Marine forecast text | National Weather Service zones PZZ535 and PZZ565 |

- **Caching:** results are saved in the browser for 30 minutes, so reloading doesn't download everything again.
- **Auto-refresh:** an open page reloads itself about every 30 minutes while you're looking at it.
- **Usage limits:** Open-Meteo's free tier is for non-commercial use, up to about 10,000 requests a day. Each visit uses 2 Open-Meteo requests.
- **Missing feeds:** if the NWS forecast or the water-temperature reading is down, the page still works without them. If Open-Meteo or NOAA tides are down, it shows a "Try again" message.
- **Buoys:** measured NDBC buoy readings are linked, not shown. NDBC doesn't allow web pages to fetch its data.

## Rebuilding (only needed to change the map or the page code)
The coastline and landmarks come from OpenStreetMap and are stored inside `index.html`. The files in `build/` regenerate the page:

```bash
cd ~/Downloads/santa-cruz-surf/build && python3 -I live.py template.html geo.json ../index.html
```

- To change the page, edit `build/template.html` (the beach list `BEACHES`, the scenes and the styles), then run the command above.
- `geo.py` rebuilds `geo.json` from the saved OpenStreetMap downloads (`chains.json`, `osm.json`, `osm2.json`). It writes the new file one folder up, so move it back into `build/` afterwards.

Coastline and landmarks © OpenStreetMap contributors.
