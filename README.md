# SwellTowns: Santa Cruz surf map

Live swell, wind and tide for twelve Santa Cruz surf breaks: one town map, and a page with a guide for each beach. It is a static site hosted on Cloudflare Pages (https://swelltowns.app, project `santacruzsurfmap`), which publishes every push to `main`.

## Folders
| Path | What it is |
|---|---|
| `build/site.json` | Site address, contact email, sponsors and ads |
| `build/towns/santa-cruz/town.json` | The breaks, their ratings settings, and the town's tide, buoy and forecast stations |
| `build/towns/santa-cruz/guides/*.md` | The text of each beach guide. Edit these to change the wording |
| `build/engine.js`, `style.css`, `*.html` | Code and layout shared by every town |
| `build/pages/` | About, privacy and "not found" pages |
| `site/` | The finished site. Made by the build, so don't edit it by hand |

## Build and preview
```bash
cd ~/Downloads/santa-cruz-surf/build && python3 -I build.py
```
```bash
cd ~/Downloads/santa-cruz-surf/build && python3 -I serve.py
```
The preview is at http://localhost:8123. The `build/` folder is kept on the owner's computer; the GitHub repo holds only the finished site. To publish, copy the contents of `realistic/site/` into the GitHub repo and push.

## The 3D version (this is the one that is published)
```bash
cd ~/Downloads/santa-cruz-surf/realistic && python3 -I make.py
```
Run it after `build.py`. It adds the aerial photos, heights and 3D views to the built site and writes the result to `realistic/site/`. Camera positions are in `realistic/shots.json`. To preview, run `python3 -I serve.py` in the same folder and open http://localhost:8124.

## Changing the address
Set `base` in `build/site.json`, then run `build.py` and `realistic/make.py`. That updates the canonical links and the sitemap.

## Adding a town
1. Add `build/towns/<town>/` with `town.json`, `geo.json` and one guide per beach, following `santa-cruz`.
2. Give each break an NWS grid cell of open water. A cell on land reports no surf.
3. Set the town's tide stations, buoy, marine zones and time zone. `functions/api/buoy.js` serves one buoy, so another town needs that extended.
4. Rebuild. The town appears at `/<town>/`. The front page shows the town named in `home_town`.

## Sponsors and ads (`build/site.json`)
- `sponsors`: `{"name": "", "url": "https://…", "text": "", "where": ["map", "cowells"]}`. Always labelled "Sponsored".
- `contact`: public email for the "Advertise here" link. Blank hides the link.
- `ads`: AdSense client and slot ids. The client id adds Google's site tag to every page and writes `ads.txt`. Ads stay off until `slot` is filled in too. Before filling it in, update the "Google ads" part of the privacy page and set up Google's consent message.

## Data
All live data is US government data, fetched by the visitor's browser: the National Weather Service grid and marine forecasts, NOAA tides and water temperature, and NDBC buoy 46236 through `functions/api/buoy.js`. Results are kept in the browser for 30 minutes. A beach page downloads only its own forecast. If a feed fails, the nearest break or tide station is used and the footer says so; if there is no swell or tide data, the page shows "Try again" and the guide still works. Don't present the site's ratings as official or imply NOAA/NWS endorsement.

Coastline and landmarks © OpenStreetMap contributors.
