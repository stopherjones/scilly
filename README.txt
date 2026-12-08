TRESCO CHANNEL TIDE VIEWER – PROTOTYPE 0.9

CONTENTS
- index.html : interactive cropped-area map and GitHub Pages entry point
- bryher_tidal_atlas.js : map rendering, cropped ASCII grid loader and controls
- serve_bryher_atlas.py : optional local static web server
- data/pois.json : cropped map points of interest in British National Grid
- data/lidar/ : cropped 1m ASCII elevation grids (the viewer uses Alternate)
- metadata/lidar/ : source metadata records for the survey grids

RUNNING LOCALLY
The map loads its elevation and points-of-interest data over HTTP, so do not
open index.html as a file. For a local preview, from this directory run:

  python serve_bryher_atlas.py

Keep that terminal open while previewing locally. Open
http://127.0.0.1:8000/ in a modern browser; the root address redirects to the
atlas. Press Ctrl+C to stop the preview server. The page requests the St Mary's
forecast and Environment Agency gauge directly from their public APIs; this
local server only serves files.

PUBLISHING ON GITHUB PAGES
The included .github/workflows/pages.yml deploys the static site from the
repository's default branch. In the GitHub repository, open Settings > Pages
and set the build and deployment source to GitHub Actions. The workflow copies only the runtime assets into the published site. No Python
server or API credentials are required after deploy.
The map uses relative paths for its script, grids, and metadata, so it works
from a GitHub Pages project-site subpath as well as a root site.

Important: make this project directory the root of its own GitHub repository
before enabling Pages. Do not publish the parent workspace directory.

GITHUB PAGES PREPARATION
- Rename the main page to index.html for static hosting.
- Call the OpenWaters forecast and Environment Agency gauge APIs directly from
  the browser; the local Python server is now just an optional static preview.
- Add a GitHub Pages Actions workflow that publishes only files used at runtime.

WHAT CHANGED IN V0.3
- Water-level slider extended from -2m to -4m mAOD.
- Added quick level buttons from -4m to +4m.
- Added toggleable map annotations for quays, landmark and names.
- Added Bar / Anneka's Quay, Church Quay and All Saints' Church markers.

WHAT CHANGED IN V0.4
- Removed the embedded elevation and contour images from the HTML.
- Load either survey surface directly from the supplied ASCII grids.
- Mosaic the nine adjacent tiles SV8713–SV8915, with overlapping valid cells
  resolved by the later tile in the deterministic tile list.
- Sample the 1m source grids at 2m for display performance and derive 5m
  elevation contours from the loaded surface.
- Link each tile to its matching source metadata XML.

WHAT CHANGED IN V0.5
- Load the seven-day St Mary's harmonic tide timeline from the OpenWaters API.
- Scrub the forecast timeline, chart tide height, and play forecast time against
  the elevation map.
- Convert LAT forecast heights to mAOD using the configured offset. Edit the
  LAT_ZERO_MAOD constant near the top of bryher_tidal_atlas.js to change it.
  Verify the value against authoritative datum records before relying on
  mapped levels.

WHAT CHANGED IN V0.6
- Add elevation, hybrid, and satellite imagery basemap options.
- Request Esri World Imagery in the mosaic's British National Grid projection so
  the imagery aligns with the LiDAR without a client-side reprojection.
- Scale the imagery background with the responsive map canvas to keep it aligned
  at different display sizes.
- Keep the elevation view available offline; hybrid and satellite views require
  an internet connection and an available Esri service.
- Display the Esri World Imagery attribution whenever that imagery is visible.

WHAT CHANGED IN V0.7
- Show observed 15-minute mean readings from Environment Agency tide gauge
  E72324. Use its linked E72339 series for values already in mAOD.
- Refresh the reading every five minutes, and allow an immediate refresh or
  an explicit one-time application of the latest mAOD reading to the map.
- The Environment Agency API typically lags by 15–30 minutes and is available
  under the Open Government Licence.

WHAT CHANGED IN V0.8
- Crop both elevation surfaces to the approximate area marked on the map image,
  about 1.53 km by 1.91 km (British National Grid cell-center bounds:
  easting 87685.5–89215.5 m, northing 13679.5–15584.5 m).
- Replace the nine full survey grids and their text sidecars with two cropped
  grids; retain source metadata records for the contributing tiles.
- Put the latest Environment Agency mAOD observation above the forecast.
- Add next-high/next-low shortcuts and clickable high/low markers to the
  seven-day forecast chart.

WHAT CHANGED IN V0.9
- Move quay and church annotations into data/pois.json and add named hills and
  islands; positions use British National Grid (EPSG:27700).
- Keep POI categories and label offsets editable in the data file, independent
  of the map rendering code.
- Publish POI data with the static site. OSM-derived locations are credited to
  OpenStreetMap contributors; Plumb and Merrick Island use supplied grid
  references.

CURRENT UI
- Show the Alternate elevation grid only; the surface picker and map legend
  have been removed.
- Keep basemap selection at the top of the side card, followed by the live
  Environment Agency reading and seven-day forecast.
- Forecast selection and playback update the mapped water level. The live
  reading can also be applied with its button; the manual height slider and
  quick-level controls are no longer shown.
- Keep map points of interest and chart high/low tide shortcuts; loading
  success messages are hidden while errors remain visible.

GEOGRAPHIC LIMITATIONS
The cropped map covers an approximate 1.53 km by 1.91 km area within the nine
supplied 1km survey tiles SV8713–SV8915; it is not the complete island. The
Bar / Anneka's Quay and Church Quay labels are approximate reference
positions. Feature coordinates should be checked against authoritative
mapping before a full-island release.

NEXT FULL-ISLAND PROJECT
To extend beyond the available nine tiles:
1. Add adjacent ASCII Grid tiles and their matching metadata records.
2. Verify matching cell size, projection and vertical datum before mosaicking.
3. Add lower-resolution overview levels for faster initial loading.
4. Move feature points/labels to a separate GeoJSON file so landmarks can be
   edited without rebuilding the map.
5. Keep tide height in mAOD and verify the tide-station datum conversion before
   connecting real predictions.

DATA ACKNOWLEDGEMENT
Elevation source: Channel Coastal Observatory, Southwest Regional Coastal
Monitoring Programme, survey flown 17–18 June 2015, tiles SV8713–SV8915.
Please acknowledge: "Image courtesy of Channel Coastal Observatory."
www.channelcoast.org
The CCO data is not for navigational use. Refer to the supplied CCO terms and
metadata when redistributing or publishing derived products.

TIDE PREDICTIONS
St Mary's tide predictions are provided by Slackwater / OpenWaters using
TICON-4 harmonic constituents and are licensed CC BY 4.0. Predictions are not
observations and do not account for weather or local effects at Bryher. The map
uses the LAT_ZERO_MAOD setting in bryher_tidal_atlas.js; verify it independently
before using the conversion for analysis.

IMPORTANT
This prototype is an illustrative visualisation, not a navigation or safety
product. It does not model connected water, waves, wind, or local weather
effects. No forecast or derived map level should be used for navigation or
safety decisions.
