const TILE_IDS = [
  'SV8713', 'SV8813', 'SV8913',
  'SV8714', 'SV8814', 'SV8914',
  'SV8715', 'SV8815', 'SV8915'
];
const TILE_SIZE = 1010;
const TILE_STEP = 1000;
const TILE_COUNT = 3;
const SOURCE_SIZE = TILE_STEP * (TILE_COUNT - 1) + TILE_SIZE;
const GRID_SIZE = Math.floor((SOURCE_SIZE - 1) / 2) + 1;
const OUTPUT_SIZE = 1200;
const CELL_SIZE = 1;
const BASE_EASTING = 87;
const BASE_NORTHING = 13;
const BASE_X = 86995.5;
const BASE_Y = 12995.5;
const LAT_ZERO_MAOD = -2.91; // Edit this: mAOD height when forecast level is 0 m LAT.
const EXPECTED_STATION_ID = 'ticon/st_marys-stm-gbr-da_idh';
const EXPECTED_DATUM = 'LAT';
const FORECAST_API_URL = 'https://api.openwaters.io/tides/stations/' +
  'ticon/st_marys-stm-gbr-da_idh/timeline?datum=LAT&units=meters';
const EA_LOCAL_STATION_ID = 'E72324';
const EA_MAOD_STATION_ID = 'E72339';
const EA_MAOD_STATION_URL = 'https://environment.data.gov.uk/flood-monitoring/id/stations/E72339';
const EA_MAOD_MEASURE = 'http://environment.data.gov.uk/flood-monitoring/id/measures/' +
  'E72339-level-tidal_level-Mean-15_min-mAOD';
const EA_LOCAL_MEASURE = 'http://environment.data.gov.uk/flood-monitoring/id/measures/' +
  'E72324-level-tidal_level-Mean-15_min-m';
const EA_AOD_DATUM = 'http://environment.data.gov.uk/flood-monitoring/def/core/datumAOD';
const LIVE_REFRESH_MS = 5 * 60 * 1000;
const IMAGERY_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?' +
  new URLSearchParams({
    bbox: '86995,12995,90005,16005',
    bboxSR: '27700',
    imageSR: '27700',
    size: `${OUTPUT_SIZE},${OUTPUT_SIZE}`,
    format: 'jpg',
    f: 'image'
  });
const SURFACES = {
  filtered: {label: 'Filtered', suffix: 'abf'},
  alternate: {label: 'Alternate', suffix: 'abu'}
};

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d', {willReadFrequently: true});
const terrainCanvas = document.createElement('canvas');
terrainCanvas.width = OUTPUT_SIZE;
terrainCanvas.height = OUTPUT_SIZE;
const terrainCtx = terrainCanvas.getContext('2d', {willReadFrequently: true});
const contourCanvas = document.createElement('canvas');
contourCanvas.width = OUTPUT_SIZE;
contourCanvas.height = OUTPUT_SIZE;
const contourCtx = contourCanvas.getContext('2d');
const sourceSelect = document.getElementById('source');
const basemapSelect = document.getElementById('basemap');
const basemapStatus = document.getElementById('basemapStatus');
const imageryCredit = document.getElementById('imageryCredit');
const loadStatus = document.getElementById('loadStatus');
const surfaceLabel = document.getElementById('surfaceLabel');
const metadataLinks = document.getElementById('metadataLinks');
const forecastCanvas = document.getElementById('forecastChart');
const forecastCtx = forecastCanvas.getContext('2d');
const forecastTime = document.getElementById('forecastTime');
const forecastStatus = document.getElementById('forecastStatus');
const forecastAt = document.getElementById('forecastAt');
const liveLevel = document.getElementById('liveLevel');
const liveTrend = document.getElementById('liveTrend');
const liveStatus = document.getElementById('liveStatus');
const refreshLiveReadingButton = document.getElementById('refreshLiveReading');
const useLiveReadingButton = document.getElementById('useLiveReading');
const datumOffsetLabel = document.getElementById('datumOffset');
const mapMode = document.getElementById('mapMode');
const useForecastButton = document.getElementById('useForecast');
const manualModeButton = document.getElementById('manualMode');
const playButton = document.getElementById('play');
const stopButton = document.getElementById('stop');
let elevation = null;
let forecast = null;
let liveReading = null;
let liveReadingLoading = false;
let forecastTimezone = 'Europe/London';
let forecastMode = false;
let activeSurface = 'filtered';
let activeBasemap = 'elevation';
let imageryLoaded = false;
let imageryPromise = null;
let playing = false;
let timer = null;
let showQuays = true;
let showLandmarks = true;
let showNames = true;

canvas.width = OUTPUT_SIZE;
canvas.height = OUTPUT_SIZE;
datumOffsetLabel.textContent = LAT_ZERO_MAOD.toFixed(2);

function setStatus(message, isError) {
  loadStatus.textContent = message;
  loadStatus.classList.toggle('error', Boolean(isError));
}

function formatForecastTime(value, options) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: forecastTimezone,
    ...options
  }).format(new Date(value));
}

function formatUtcTime(value, options) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    ...options
  }).format(new Date(value));
}

function forecastHeight(sample) {
  return sample.level + LAT_ZERO_MAOD;
}

function updateForecastSelection() {
  if (!forecast) return;
  const index = Number(forecastTime.value);
  const sample = forecast.timeline[index];
  if (!sample) return;
  const mapHeight = forecastHeight(sample);
  forecastAt.textContent =
    `${formatForecastTime(sample.time, {weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short'})} · ` +
    `${sample.level.toFixed(2)} m LAT · ${mapHeight.toFixed(2)} mAOD`;
  drawForecastChart();
  if (forecastMode) {
    document.getElementById('level').value = mapHeight.toFixed(2);
    render();
  }
}

function setForecastMode() {
  if (!forecast) return;
  forecastMode = true;
  useForecastButton.setAttribute('aria-pressed', 'true');
  manualModeButton.setAttribute('aria-pressed', 'false');
  mapMode.textContent = `Showing St Mary’s forecast in mAOD using 0 m LAT = ${LAT_ZERO_MAOD.toFixed(2)} mAOD.`;
  updateForecastSelection();
}

function setManualMode() {
  if (playing) stop();
  forecastMode = false;
  useForecastButton.setAttribute('aria-pressed', 'false');
  manualModeButton.setAttribute('aria-pressed', 'true');
  mapMode.textContent = 'Manual map height in mAOD; choose “Use forecast” to sync with St Mary’s.';
}

function drawForecastChart() {
  if (!forecast) return;
  const width = forecastCanvas.width;
  const height = forecastCanvas.height;
  const left = 43;
  const right = width - 12;
  const top = 12;
  const bottom = height - 25;
  const values = forecast.timeline.map(forecastHeight);
  const minimum = Math.floor(Math.min(...values) * 2) / 2;
  const maximum = Math.ceil(Math.max(...values) * 2) / 2;
  const verticalRange = Math.max(maximum - minimum, 0.5);
  const pointX = index => left + index / Math.max(values.length - 1, 1) * (right - left);
  const pointY = value => bottom - (value - minimum) / verticalRange * (bottom - top);

  forecastCtx.clearRect(0, 0, width, height);
  forecastCtx.font = '12px ui-sans-serif,system-ui';
  forecastCtx.textAlign = 'right';
  forecastCtx.textBaseline = 'middle';
  for (let tick = 0; tick <= 2; tick += 1) {
    const level = minimum + verticalRange * tick / 2;
    const y = pointY(level);
    forecastCtx.strokeStyle = '#e4ddcf';
    forecastCtx.lineWidth = 1;
    forecastCtx.beginPath();
    forecastCtx.moveTo(left, y);
    forecastCtx.lineTo(right, y);
    forecastCtx.stroke();
    forecastCtx.fillStyle = '#756e61';
    forecastCtx.fillText(level.toFixed(1), left - 6, y);
  }

  forecastCtx.beginPath();
  values.forEach((value, index) => {
    if (index === 0) forecastCtx.moveTo(pointX(index), pointY(value));
    else forecastCtx.lineTo(pointX(index), pointY(value));
  });
  forecastCtx.strokeStyle = '#397e91';
  forecastCtx.lineWidth = 2;
  forecastCtx.stroke();

  const selectedIndex = Number(forecastTime.value);
  const selectedX = pointX(selectedIndex);
  const selectedY = pointY(values[selectedIndex]);
  forecastCtx.strokeStyle = '#9b6242';
  forecastCtx.lineWidth = 1;
  forecastCtx.beginPath();
  forecastCtx.moveTo(selectedX, top);
  forecastCtx.lineTo(selectedX, bottom);
  forecastCtx.stroke();
  forecastCtx.fillStyle = '#9b6242';
  forecastCtx.beginPath();
  forecastCtx.arc(selectedX, selectedY, 4, 0, Math.PI * 2);
  forecastCtx.fill();

  forecastCtx.textAlign = 'left';
  forecastCtx.textBaseline = 'top';
  forecastCtx.fillStyle = '#756e61';
  forecastCtx.fillText(formatForecastTime(forecast.timeline[0].time, {day: 'numeric', month: 'short'}), left, bottom + 7);
  forecastCtx.textAlign = 'right';
  forecastCtx.fillText(formatForecastTime(forecast.timeline[values.length - 1].time, {day: 'numeric', month: 'short'}), right, bottom + 7);
}

async function loadForecast() {
  useForecastButton.disabled = true;
  playButton.disabled = true;
  stopButton.disabled = true;
  forecastStatus.classList.remove('error');
  forecastStatus.textContent = 'Loading St Mary’s harmonic prediction…';
  try {
    const response = await fetch(FORECAST_API_URL);
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || `Tide API request failed (HTTP ${response.status}).`);
    }

    const result = await response.json();
    if (
      result.datum !== EXPECTED_DATUM ||
      result.units !== 'meters' ||
      result.station?.id !== EXPECTED_STATION_ID ||
      !Array.isArray(result.timeline) ||
      result.timeline.length < 2
    ) {
      throw new Error('The tide API returned an unexpected station, datum, unit, or timeline.');
    }
    const timeline = result.timeline.map(sample => ({
      time: sample.time,
      level: Number(sample.level)
    }));
    if (timeline.some(sample => !Number.isFinite(Date.parse(sample.time)) || !Number.isFinite(sample.level))) {
      throw new Error('The tide API returned invalid forecast samples.');
    }
    for (let index = 1; index < timeline.length; index += 1) {
      if (Date.parse(timeline[index].time) <= Date.parse(timeline[index - 1].time)) {
        throw new Error('The tide API timeline is not in increasing time order.');
      }
    }

    forecast = {timeline};
    forecastTimezone = result.station.timezone || forecastTimezone;
    document.getElementById('forecastCredits').textContent =
      result.station.attribution || 'Slackwater database; TICON-4, licensed CC BY 4.0.';
    const now = Date.now();
    let nearestIndex = 0;
    for (let index = 1; index < timeline.length; index += 1) {
      if (Math.abs(Date.parse(timeline[index].time) - now) < Math.abs(Date.parse(timeline[nearestIndex].time) - now)) {
        nearestIndex = index;
      }
    }
    forecastTime.max = String(timeline.length - 1);
    forecastTime.value = String(nearestIndex);
    useForecastButton.disabled = false;
    playButton.disabled = false;
    stopButton.disabled = false;
    forecastStatus.textContent =
      `Loaded ${timeline.length} ten-minute predictions for ${result.station.name} (${forecastTimezone}); heights are relative to ${result.datum}.`;
    setForecastMode();
  } catch (error) {
    forecastStatus.textContent = `${error.message} Check your internet connection and the OpenWaters service.`;
    forecastStatus.classList.add('error');
    console.error('Unable to load the St Mary’s tide forecast:', error);
  }
}

async function loadEnvironmentAgencyReading() {
  if (liveReadingLoading) return;
  liveReadingLoading = true;
  refreshLiveReadingButton.disabled = true;
  liveStatus.classList.remove('error');
  liveStatus.textContent = liveReading
    ? 'Refreshing the Environment Agency reading…'
    : 'Loading the Environment Agency reading…';
  try {
    const response = await fetch(EA_MAOD_STATION_URL);
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || `Environment Agency request failed (HTTP ${response.status}).`);
    }

    const result = await response.json();
    const station = result.items;
    const measure = station?.measures;
    const reading = measure?.latestReading;
    if (
      result.meta?.publisher !== 'Environment Agency' ||
      station?.stationReference !== EA_MAOD_STATION_ID ||
      !Number.isFinite(station.lat) ||
      !Number.isFinite(station.long) ||
      Math.abs(station.lat - 49.91786) > 0.001 ||
      Math.abs(station.long + 6.31722) > 0.001 ||
      measure?.stationReference !== EA_MAOD_STATION_ID ||
      measure?.unitName !== 'mAOD' ||
      measure?.datumType !== EA_AOD_DATUM ||
      measure?.localDatumMeasure !== EA_LOCAL_MEASURE ||
      measure?.['@id'] !== EA_MAOD_MEASURE ||
      reading?.measure !== EA_MAOD_MEASURE ||
      !Number.isFinite(reading?.value) ||
      !Number.isFinite(Date.parse(reading?.dateTime))
    ) {
      throw new Error('The Environment Agency returned unexpected station or mAOD reading data.');
    }

    liveReading = {value: reading.value, time: reading.dateTime};
    liveLevel.textContent = `${reading.value.toFixed(2)} mAOD`;
    liveTrend.textContent = 'Latest 15-minute mean · observed at St Mary’s';
    const levelInput = document.getElementById('level');
    const isInRange =
      reading.value >= Number(levelInput.min) &&
      reading.value <= Number(levelInput.max);
    useLiveReadingButton.disabled = !isInRange;
    const ageMinutes = Math.max(0, Math.floor((Date.now() - Date.parse(reading.dateTime)) / 60000));
    const rangeNote = isInRange
      ? ''
      : ' This reading is outside the map control range and cannot be applied.';
    const ageNote = ageMinutes > 30
      ? ` The latest available sample is ${ageMinutes} minutes old.`
      : '';
    liveStatus.textContent =
      `Latest sample: ${formatUtcTime(reading.dateTime, {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short'})}. ` +
      `The API usually lags 15–30 minutes; refreshes every 5 minutes.${ageNote}${rangeNote}`;
  } catch (error) {
    liveStatus.textContent = liveReading
      ? `${error.message} Showing the previous gauge reading.`
      : `${error.message} Check your internet connection and the Environment Agency service.`;
    liveStatus.classList.add('error');
    console.error('Unable to load the Environment Agency St Mary’s gauge:', error);
  } finally {
    liveReadingLoading = false;
    refreshLiveReadingButton.disabled = false;
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function mix(start, end, amount) {
  return start + (end - start) * amount;
}

function land(height) {
  if (height < 1) return [235, 225, 204];
  if (height < 3) return [226, 221, 193];
  if (height < 8) return [203, 207, 166];
  if (height < 18) return [171, 190, 143];
  if (height < 35) return [151, 174, 127];
  return [184, 177, 151];
}

function seabed(height) {
  const amount = clamp(-height / 12, 0, 1);
  return [mix(205, 94, amount), mix(218, 157, amount), mix(196, 174, amount)];
}

function water(depth) {
  const amount = clamp(depth / 4, 0, 1);
  return [mix(174, 27, amount), mix(220, 91, amount), mix(213, 126, amount)];
}

function readHeader(lines, filename) {
  const header = {};
  for (let index = 0; index < 6; index += 1) {
    const parts = lines[index].trim().split(/\s+/);
    if (parts.length !== 2) {
      throw new Error(`${filename} has an invalid ASCII grid header.`);
    }
    header[parts[0].toLowerCase()] = Number(parts[1]);
  }
  for (const key of ['ncols', 'nrows', 'xllcenter', 'yllcenter', 'cellsize', 'nodata_value']) {
    if (!Number.isFinite(header[key])) {
      throw new Error(`${filename} is missing the ${key} grid header value.`);
    }
  }
  return header;
}

async function loadTile(tileId, surface, grid) {
  const {suffix} = SURFACES[surface];
  const filename = `${tileId}_20150618${suffix}.asc`;
  const response = await fetch(`data/lidar/${filename}`);
  if (!response.ok) {
    throw new Error(`Could not load data/lidar/${filename} (HTTP ${response.status}).`);
  }

  const lines = (await response.text()).split(/\r?\n/);
  const header = readHeader(lines, filename);
  const easting = Number(tileId.slice(2, 4));
  const northing = Number(tileId.slice(4, 6));
  const columnOffset = (easting - BASE_EASTING) * TILE_STEP;
  const rowOffset = (BASE_NORTHING + TILE_COUNT - 1 - northing) * TILE_STEP;
  const expectedX = BASE_X + columnOffset;
  const expectedY = BASE_Y + (northing - BASE_NORTHING) * TILE_STEP;

  if (
    header.ncols !== TILE_SIZE ||
    header.nrows !== TILE_SIZE ||
    header.cellsize !== CELL_SIZE ||
    Math.abs(header.xllcenter - expectedX) > 0.001 ||
    Math.abs(header.yllcenter - expectedY) > 0.001
  ) {
    throw new Error(`${filename} does not match the expected 1 m tile grid.`);
  }

  for (let sourceRow = 0; sourceRow < TILE_SIZE; sourceRow += 1) {
    const values = lines[sourceRow + 6].trim().split(/\s+/);
    if (values.length !== TILE_SIZE) {
      throw new Error(`${filename} row ${sourceRow + 1} has ${values.length} values; expected ${TILE_SIZE}.`);
    }

    const mosaicRow = rowOffset + sourceRow;
    if (mosaicRow % 2 !== 0) continue;
    const destinationRow = (mosaicRow / 2) * GRID_SIZE;

    for (let column = 0; column < TILE_SIZE; column += 1) {
      const mosaicColumn = columnOffset + column;
      if (mosaicColumn % 2 !== 0) continue;

      const value = Number(values[column]);
      if (!Number.isFinite(value)) {
        throw new Error(`${filename} contains a non-numeric elevation at row ${sourceRow + 1}.`);
      }
      if (value !== header.nodata_value) {
        grid[destinationRow + mosaicColumn / 2] = value;
      }
    }
  }
}

function buildContours(grid) {
  const scale = (OUTPUT_SIZE - 1) / (GRID_SIZE - 1);
  let minimum = Infinity;
  let maximum = -Infinity;
  for (let index = 0; index < grid.length; index += 1) {
    const value = grid[index];
    if (Number.isFinite(value)) {
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
    }
  }
  if (!Number.isFinite(minimum)) return;

  contourCtx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  const firstLevel = Math.ceil(minimum / 5) * 5;
  for (let level = firstLevel; level <= maximum; level += 5) {
    contourCtx.beginPath();
    const points = new Float32Array(8);
    for (let y = 0; y < GRID_SIZE - 1; y += 1) {
      for (let x = 0; x < GRID_SIZE - 1; x += 1) {
        const index = y * GRID_SIZE + x;
        const topLeft = grid[index];
        const topRight = grid[index + 1];
        const bottomRight = grid[index + GRID_SIZE + 1];
        const bottomLeft = grid[index + GRID_SIZE];
        if (
          !Number.isFinite(topLeft) ||
          !Number.isFinite(topRight) ||
          !Number.isFinite(bottomRight) ||
          !Number.isFinite(bottomLeft)
        ) continue;

        let count = 0;
        if ((topLeft < level && topRight >= level) || (topRight < level && topLeft >= level)) {
          const fraction = (level - topLeft) / (topRight - topLeft);
          points[count++] = x + fraction;
          points[count++] = y;
        }
        if ((topRight < level && bottomRight >= level) || (bottomRight < level && topRight >= level)) {
          const fraction = (level - topRight) / (bottomRight - topRight);
          points[count++] = x + 1;
          points[count++] = y + fraction;
        }
        if ((bottomRight < level && bottomLeft >= level) || (bottomLeft < level && bottomRight >= level)) {
          const fraction = (level - bottomRight) / (bottomLeft - bottomRight);
          points[count++] = x + 1 - fraction;
          points[count++] = y + 1;
        }
        if ((bottomLeft < level && topLeft >= level) || (topLeft < level && bottomLeft >= level)) {
          const fraction = (level - bottomLeft) / (topLeft - bottomLeft);
          points[count++] = x;
          points[count++] = y + 1 - fraction;
        }

        if (count >= 4) {
          contourCtx.moveTo(points[0] * scale, points[1] * scale);
          contourCtx.lineTo(points[2] * scale, points[3] * scale);
        }
        if (count === 8) {
          contourCtx.moveTo(points[4] * scale, points[5] * scale);
          contourCtx.lineTo(points[6] * scale, points[7] * scale);
        }
      }
    }
    contourCtx.strokeStyle = level === 0 ? 'rgba(74, 66, 49, .62)' : 'rgba(74, 66, 49, .32)';
    contourCtx.lineWidth = level === 0 ? 1 : 0.65;
    contourCtx.stroke();
  }
}

function setMetadataLinks(surface) {
  const {suffix} = SURFACES[surface];
  metadataLinks.replaceChildren();
  for (const tileId of TILE_IDS) {
    const link = document.createElement('a');
    link.href = `metadata/lidar/${tileId}_20150618${suffix}.asc.xml`;
    link.textContent = tileId;
    link.target = '_blank';
    link.rel = 'noopener';
    metadataLinks.append(link);
  }
}

async function loadSurface(surface) {
  const {label} = SURFACES[surface];
  sourceSelect.disabled = true;
  setStatus(`Loading ${label.toLowerCase()} elevations from nine 1 m ASCII grids…`);
  try {
    const nextElevation = new Float32Array(GRID_SIZE * GRID_SIZE);
    nextElevation.fill(Number.NaN);
    for (const tileId of TILE_IDS) {
      await loadTile(tileId, surface, nextElevation);
    }

    elevation = nextElevation;
    activeSurface = surface;
    surfaceLabel.textContent = `${label} elevation · 1 m source, 2 m display sample`;
    setMetadataLinks(surface);
    buildContours(elevation);
    render();
    setStatus(`Loaded all nine ${label.toLowerCase()} tiles from data/lidar.`);
  } catch (error) {
    sourceSelect.value = activeSurface;
    setStatus(`${error.message} Serve or host this page over HTTP/HTTPS so it can read data/ and metadata/.`, true);
    console.error('Unable to load the elevation mosaic:', error);
  } finally {
    sourceSelect.disabled = false;
  }
}

function render() {
  if (!elevation) return;
  const level = Number(document.getElementById('level').value);
  document.getElementById('levelText').textContent = `${level >= 0 ? '+' : ''}${level.toFixed(2)} mAOD`;
  const image = terrainCtx.createImageData(OUTPUT_SIZE, OUTPUT_SIZE);
  const pixels = image.data;
  const sampleScale = (GRID_SIZE - 1) / (OUTPUT_SIZE - 1);

  for (let y = 0; y < OUTPUT_SIZE; y += 1) {
    const sourceY = Math.round(y * sampleScale);
    for (let x = 0; x < OUTPUT_SIZE; x += 1) {
      const sourceX = Math.round(x * sampleScale);
      const index = sourceY * GRID_SIZE + sourceX;
      const pixel = (y * OUTPUT_SIZE + x) * 4;
      const height = elevation[index];
      if (!Number.isFinite(height)) {
        pixels[pixel] = 242;
        pixels[pixel + 1] = 237;
        pixels[pixel + 2] = 226;
        pixels[pixel + 3] = activeBasemap === 'elevation' ? 255 : 0;
        continue;
      }

      const isWater = height <= level;
      let color;
      if (isWater) {
        const base = seabed(height);
        const tint = water(level - height);
        color = [
          mix(base[0], tint[0], 0.58),
          mix(base[1], tint[1], 0.58),
          mix(base[2], tint[2], 0.58)
        ];
      } else if (height < 0) {
        color = [218, 202, 170];
      } else {
        color = land(height);
      }

      if (
        sourceX > 0 &&
        sourceX < GRID_SIZE - 1 &&
        sourceY > 0 &&
        sourceY < GRID_SIZE - 1
      ) {
        const left = elevation[index - 1];
        const right = elevation[index + 1];
        const above = elevation[index - GRID_SIZE];
        const below = elevation[index + GRID_SIZE];
        if (
          Number.isFinite(left) &&
          Number.isFinite(right) &&
          Number.isFinite(above) &&
          Number.isFinite(below)
        ) {
          const dx = right - left;
          const dy = below - above;
          const shade = clamp(1 - (dx * 0.009 + dy * 0.006), 0.88, 1.1);
          color = color.map(value => clamp(value * shade, 0, 255));
        }
      }

      const waterEdge = height <= level && (
        (sourceX > 0 && Number.isFinite(elevation[index - 1]) && elevation[index - 1] > level) ||
        (sourceX < GRID_SIZE - 1 && Number.isFinite(elevation[index + 1]) && elevation[index + 1] > level) ||
        (sourceY > 0 && Number.isFinite(elevation[index - GRID_SIZE]) && elevation[index - GRID_SIZE] > level) ||
        (sourceY < GRID_SIZE - 1 && Number.isFinite(elevation[index + GRID_SIZE]) && elevation[index + GRID_SIZE] > level)
      );
      if (waterEdge) color = [18, 77, 96];
      pixels[pixel] = color[0];
      pixels[pixel + 1] = color[1];
      pixels[pixel + 2] = color[2];
      if (activeBasemap === 'elevation') pixels[pixel + 3] = 255;
      else if (activeBasemap === 'hybrid') pixels[pixel + 3] = 165;
      else pixels[pixel + 3] = isWater ? 190 : 0;
    }
  }

  terrainCtx.putImageData(image, 0, 0);
  ctx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  ctx.drawImage(terrainCanvas, 0, 0);
  ctx.drawImage(contourCanvas, 0, 0);
  drawMapFurniture();
}

function loadImagery() {
  if (imageryLoaded) return Promise.resolve();
  if (imageryPromise) return imageryPromise;
  imageryPromise = new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      imageryLoaded = true;
      resolve();
    };
    image.onerror = () => reject(new Error('Esri World Imagery could not be loaded.'));
    image.src = IMAGERY_URL;
  });
  return imageryPromise;
}

async function setBasemap(mode) {
  activeBasemap = mode;
  imageryCredit.hidden = mode === 'elevation';
  if (mode === 'elevation') {
    canvas.style.backgroundImage = 'none';
    basemapStatus.textContent = 'Elevation view works offline; imagery requires an internet connection.';
    render();
    return;
  }

  basemapStatus.classList.remove('error');
  basemapStatus.textContent = 'Loading aligned Esri World Imagery…';
  canvas.style.backgroundImage = `url("${IMAGERY_URL}")`;
  render();
  try {
    await loadImagery();
    if (activeBasemap !== mode) return;
    canvas.style.backgroundImage = `url("${IMAGERY_URL}")`;
    basemapStatus.textContent = mode === 'hybrid'
      ? 'Esri imagery with a translucent elevation and tidal-water overlay.'
      : 'Esri imagery with tidal-water inundation, contours, and map annotations.';
    render();
  } catch (error) {
    imageryPromise = null;
    if (activeBasemap !== mode) return;
    activeBasemap = 'elevation';
    basemapSelect.value = 'elevation';
    imageryCredit.hidden = true;
    document.querySelectorAll('[data-elevation-key]').forEach(key => {
      key.hidden = false;
    });
    canvas.style.backgroundImage = 'none';
    basemapStatus.textContent = `${error.message} Check the internet connection and try again.`;
    basemapStatus.classList.add('error');
    render();
    console.error('Unable to load satellite imagery:', error);
  }
}

function drawLabel(text, x, y, align = 'left') {
  if (!showNames) return;
  ctx.save();
  ctx.font = '600 16px ui-sans-serif,system-ui';
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(text).width;
  const left = align === 'right' ? x - width - 7 : x - 7;
  ctx.fillStyle = 'rgba(250,247,239,.88)';
  ctx.strokeStyle = 'rgba(112,96,70,.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(left, y - 12, width + 14, 24, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#403a30';
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawQuay(x, y, label, dx, dy) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#f8f4e9';
  ctx.strokeStyle = '#315e6b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#315e6b';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-7, 1);
  ctx.lineTo(7, 1);
  ctx.moveTo(-4, -5);
  ctx.lineTo(-4, 7);
  ctx.moveTo(4, -5);
  ctx.lineTo(4, 7);
  ctx.stroke();
  ctx.restore();
  if (showNames) drawLabel(label, x + dx, y + dy, dx < 0 ? 'right' : 'left');
}

function drawLandmark(x, y, symbol, label, dx, dy) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#fffaf0';
  ctx.strokeStyle = '#756044';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#756044';
  ctx.font = 'bold 15px Georgia';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, 0, 1);
  ctx.restore();
  if (showNames) drawLabel(label, x + dx, y + dy, dx < 0 ? 'right' : 'left');
}

function drawMapFurniture() {
  ctx.save();
  const scale = (OUTPUT_SIZE - 1) / (GRID_SIZE - 1);
  const tileX = TILE_STEP / 2;
  const mapPoint = (x, y) => ({
    x: (tileX + x / 2) * scale,
    y: (y / 2) * scale
  });

  if (showQuays) {
    const barQuay = mapPoint(287, 674);
    const churchQuay = mapPoint(131, 998);
    drawQuay(barQuay.x, barQuay.y, 'Bar / Anneka’s Quay', 18, -24);
    drawQuay(churchQuay.x, churchQuay.y, 'Church Quay', 18, -27);
  }
  if (showLandmarks) {
    const church = mapPoint(8, 998);
    drawLandmark(church.x, church.y, '✚', 'All Saints’ Church', 18, -55);
  }

  const scaleLength = 50 * scale;
  ctx.fillStyle = 'rgba(250,247,239,.86)';
  ctx.fillRect(22, OUTPUT_SIZE - 76, scaleLength + 60, 54);
  ctx.strokeStyle = '#655b49';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(36, OUTPUT_SIZE - 47);
  ctx.lineTo(36 + scaleLength, OUTPUT_SIZE - 47);
  ctx.moveTo(36, OUTPUT_SIZE - 53);
  ctx.lineTo(36, OUTPUT_SIZE - 41);
  ctx.moveTo(36 + scaleLength, OUTPUT_SIZE - 53);
  ctx.lineTo(36 + scaleLength, OUTPUT_SIZE - 41);
  ctx.stroke();
  ctx.fillStyle = '#514838';
  ctx.font = '14px Georgia';
  ctx.fillText('100 m', 40, OUTPUT_SIZE - 57);

  ctx.fillStyle = 'rgba(250,247,239,.86)';
  ctx.fillRect(OUTPUT_SIZE - 74, 16, 58, 86);
  ctx.strokeStyle = '#514838';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(OUTPUT_SIZE - 45, 82);
  ctx.lineTo(OUTPUT_SIZE - 45, 38);
  ctx.lineTo(OUTPUT_SIZE - 57, 55);
  ctx.moveTo(OUTPUT_SIZE - 45, 38);
  ctx.lineTo(OUTPUT_SIZE - 33, 55);
  ctx.stroke();
  ctx.fillStyle = '#514838';
  ctx.font = 'bold 17px Georgia';
  ctx.textAlign = 'center';
  ctx.fillText('N', OUTPUT_SIZE - 45, 31);
  ctx.restore();
}

function stop() {
  playing = false;
  if (timer) clearInterval(timer);
  timer = null;
  playButton.textContent = '▶ Play';
}

document.getElementById('level').addEventListener('input', () => {
  setManualMode();
  render();
});
basemapSelect.addEventListener('change', event => {
  const mode = event.target.value;
  document.querySelectorAll('[data-elevation-key]').forEach(key => {
    key.hidden = mode === 'satellite';
  });
  setBasemap(mode);
});
sourceSelect.addEventListener('change', event => loadSurface(event.target.value));
forecastTime.addEventListener('input', updateForecastSelection);
forecastCanvas.addEventListener('click', event => {
  if (!forecast) return;
  const bounds = forecastCanvas.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width;
  const index = Math.round(clamp(x, 0, 1) * (forecast.timeline.length - 1));
  forecastTime.value = String(index);
  setForecastMode();
});
useForecastButton.addEventListener('click', setForecastMode);
manualModeButton.addEventListener('click', setManualMode);
document.querySelectorAll('[data-level]').forEach(button => {
  button.addEventListener('click', () => {
    setManualMode();
    document.getElementById('level').value = button.dataset.level;
    render();
  });
});
document.getElementById('play').addEventListener('click', () => {
  if (playing || !forecast) return;
  setForecastMode();
  playing = true;
  playButton.textContent = 'Ⅱ Playing';
  timer = setInterval(() => {
    const index = Number(forecastTime.value);
    if (index >= forecast.timeline.length - 1) {
      stop();
      return;
    }
    forecastTime.value = String(index + 1);
    updateForecastSelection();
  }, 400);
});
stopButton.addEventListener('click', stop);
refreshLiveReadingButton.addEventListener('click', loadEnvironmentAgencyReading);
useLiveReadingButton.addEventListener('click', () => {
  if (!liveReading || useLiveReadingButton.disabled) return;
  const levelInput = document.getElementById('level');
  setManualMode();
  levelInput.value = String(liveReading.value);
  render();
  mapMode.textContent =
    `Map set to the St Mary’s Environment Agency reading at ${formatUtcTime(liveReading.time, {hour: '2-digit', minute: '2-digit', timeZoneName: 'short'})} mAOD. Choose “Use forecast” to return to the prediction.`;
});
document.getElementById('toggleQuays').addEventListener('click', event => {
  showQuays = !showQuays;
  event.currentTarget.setAttribute('aria-pressed', showQuays);
  render();
});
document.getElementById('toggleLandmarks').addEventListener('click', event => {
  showLandmarks = !showLandmarks;
  event.currentTarget.setAttribute('aria-pressed', showLandmarks);
  render();
});
document.getElementById('toggleNames').addEventListener('click', event => {
  showNames = !showNames;
  event.currentTarget.setAttribute('aria-pressed', showNames);
  render();
});

if (window.location.protocol === 'file:') {
  setStatus('Serve this project over HTTP to load the ASCII grids and metadata (see README.txt).', true);
  forecastStatus.textContent = 'Serve this project with “python serve_bryher_atlas.py” to load the St Mary’s forecast.';
  forecastStatus.classList.add('error');
  liveStatus.textContent = 'Serve this project with “python serve_bryher_atlas.py” to load the live gauge.';
  liveStatus.classList.add('error');
} else {
  loadSurface('filtered');
  loadForecast();
  loadEnvironmentAgencyReading();
  setInterval(loadEnvironmentAgencyReading, LIVE_REFRESH_MS);
}
