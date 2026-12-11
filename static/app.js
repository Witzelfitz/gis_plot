/* gis_plot frontend */

const SWITZERLAND_BBOX = [2480000, 1070000, 2840000, 1300000];
const INITIAL_SELECTION_BBOX = [2744250, 1252716, 2746520, 1255623];
const MAP_RATIO = PRINT_LAYOUT.width / PRINT_LAYOUT.height;
const MIN_FRAME_WIDTH_M = 50;
const DEFAULT_SELECTED_LAYER_IDS = ['ch.swisstopo.pixelkarte-farbe'];
const RECOMMENDED_LAYER_IDS = [
  'ch.swisstopo.pixelkarte-farbe',
  'ch.swisstopo.swisstlm3d-karte-farbe',
  'ch.babs.kulturgueter',
  'ch.ensi.zonenplan-notfallschutz-kernanlagen',
  'ch.bakom.notruf-112_zentral',
  'ch.bakom.notruf-117_zentral',
  'ch.bakom.notruf-118_zentral',
  'ch.bakom.notruf-144_zentral',
];
const LV95_PROJ = '+proj=somerc +lat_0=46.95240555555556 +lon_0=7.439583333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs +type=crs';

const layerList = document.getElementById('layers');
const layerFilterInput = document.getElementById('layer-filter');
const generateBtn = document.getElementById('generate-btn');
const pdfOnlyBtn = document.getElementById('pdf-only');
const statusEl = document.getElementById('status');
const useViewBtn = document.getElementById('use-view-btn');
const resetExtentBtn = document.getElementById('reset-extent-btn');
const shrinkFrameBtn = document.getElementById('shrink-frame-btn');
const growFrameBtn = document.getElementById('grow-frame-btn');
const selectionSummaryEl = document.getElementById('selection-summary');
const frameInputs = {
  centerX: document.getElementById('center-x'),
  centerY: document.getElementById('center-y'),
  width: document.getElementById('frame-width'),
  height: document.getElementById('frame-height'),
};

let availableLayers = [];
const selectedLayerIds = new Set(DEFAULT_SELECTED_LAYER_IDS);
const titleInput = document.getElementById('title');
let linkReady = false;
let linkTimer;
const scaleInput = document.getElementById('scale');
const placeInput = document.getElementById('place-preset');
const grayscaleInput = document.getElementById('grayscale');
const opacityInput = document.getElementById('opacity');
const preview = document.getElementById('preview-image');
const previewStatus = document.getElementById('preview-status');
const selectedList = document.getElementById('selected-layers');
const moreLayers = document.getElementById('more-layers');
let resultLimit = 40;
let previewTimer;
let previewRevision = 0;
let selection = null;
let map;
let selectionRectangle;
let selectionCenterMarker;
let selectionCornerMarkers = [];

proj4.defs('EPSG:2056', LV95_PROJ);

for (const denominator of PRINT_LAYOUT.scales) {
  scaleInput.add(new Option('1:' + denominator.toLocaleString('de-CH'), denominator));
}

for (const place of PLACE_PRESETS) {
  placeInput.add(new Option(place.name, place.name));
}

initialize();

async function initialize() {
  const hash = location.hash;
  window.addEventListener('hashchange', () => {
    clearTimeout(linkTimer);
    location.reload();
  });
  initMap();
  let linkError;
  if (hash) {
    try {
      let fragment = hash;
      if (hash.startsWith('#karte=')) {
        const id = hash.slice(7);
        if (!/^[a-f0-9]{32}$/.test(id)) throw new Error('Ungültiger Kurzlink.');
        const res = await fetch('/api/map-links/' + id);
        if (!res.ok) throw new Error('Gespeicherte Karte nicht verfügbar.');
        fragment = (await res.json()).fragment;
      }
      const state = MapLink.decode(fragment, PRINT_LAYOUT.scales);
      selectedLayerIds.clear();
      state.layers.forEach(id => selectedLayerIds.add(id));
      selection = state.printArea;
      scaleInput.value = state.scale || '';
      setScaleControls();
      titleInput.value = state.title;
      grayscaleInput.checked = state.grayscale;
      opacityInput.value = state.opacity;
      updatePreviewTone();
      renderSelection({ fitMap: !state.viewport, placeName: state.place });
      if (state.viewport) map.setView(state.viewport.slice(0, 2), state.viewport[2], { animate: false });
    } catch (error) {
      linkError = error.message;
    }
  }
  attachEvents();
  map.on('moveend', scheduleLink);
  linkReady = true;
  if (!hash) updateLink();
  await loadLayers();
  if (linkError) setStatus('error', linkError);
}

function currentSettings() {
  const center = map.getCenter();
  return {
    layers: [...selectedLayerIds], printArea: { ...selection }, scale: Number(scaleInput.value) || undefined,
    grayscale: grayscaleInput.checked, opacity: Number(opacityInput.value),
    title: titleInput.value.trim(), place: placeInput.value,
    viewport: [center.lat, center.lng, map.getZoom()],
  };
}

function updateLink() {
  clearTimeout(linkTimer);
  const hash = MapLink.encode(currentSettings());
  if (hash !== location.hash) history.replaceState(null, '', hash);
  document.getElementById('share-url').value = location.href;
  return location.href;
}

function scheduleLink() {
  if (!linkReady) return;
  clearTimeout(linkTimer);
  linkTimer = setTimeout(updateLink, 150);
}

async function copyLink() {
  const url = updateLink();
  try {
    await navigator.clipboard.writeText(url);
    setStatus('ok', 'Kartenlink kopiert.');
  } catch {
    const field = document.getElementById('share-url');
    field.hidden = false;
    field.select();
    setStatus('', 'Kartenlink zum Kopieren markiert.');
  }
}

// ---------------------------------------------------------------------------
// Map setup
// ---------------------------------------------------------------------------

function initMap() {
  map = L.map('map', {
    zoomControl: true,
  });

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap-Mitwirkende',
  }).addTo(map);

  const drawControl = new L.Control.Draw({
    position: 'topleft',
    draw: {
      polyline: false,
      polygon: false,
      circle: false,
      marker: false,
      circlemarker: false,
      rectangle: {
        shapeOptions: {
          color: '#2f80ed',
          weight: 1.5,
          dashArray: '6 4',
        },
      },
    },
    edit: false,
  });

  map.addControl(drawControl);
  map.on(L.Draw.Event.CREATED, event => {
    const drawnBbox = boundsToBbox(event.layer.getBounds());
    selection = createSelectionFromBbox(drawnBbox, {
      mode: 'cover',
    });
    renderSelection({ fitMap: false });
  });

  selection = createSelectionFromBbox(INITIAL_SELECTION_BBOX, {
    mode: 'cover',
  });
  renderSelection({ fitMap: true });
}

// ---------------------------------------------------------------------------
// Load and render layers
// ---------------------------------------------------------------------------

async function loadLayers() {
  setStatus('', 'Lade verfügbare WMS-Layer ...');
  try {
    const res = await fetch('/api/layers');
    const data = await res.json();

    if (data.error) {
      throw new Error(data.error);
    }

    availableLayers = data;
    renderSelectedLayers();
    renderLayerOptions();
    const missing = [...selectedLayerIds].filter(id => !data.some(layer => layer.id === id));
    setStatus(missing.length ? 'error' : '', missing.length ? 'Ebene aktuell nicht verfügbar: ' + missing.join(', ') : '');
  } catch (err) {
    setStatus('error', `Fehler beim Laden der Layer: ${err.message}`);
  }
}

function renderLayerOptions() {
  const query = layerFilterInput.value.trim().toLowerCase();

  const filteredLayers = availableLayers.filter(layer => {
    if (!query) {
      return true;
    }

    return `${layer.title} ${layer.id} ${layer.abstract}`.toLowerCase().includes(query);
  });

  const recommendedLayers = [];
  const otherLayers = [];
  const recommendedSet = new Set(RECOMMENDED_LAYER_IDS);

  filteredLayers.forEach(layer => {
    if (isPinnedTopLayer(layer) || recommendedSet.has(layer.id)) {
      recommendedLayers.push(layer);
    } else {
      otherLayers.push(layer);
    }
  });

  recommendedLayers.sort(compareRecommendedLayers);
  otherLayers.sort((left, right) => left.title.localeCompare(right.title, 'de', { sensitivity: 'base' }));

  layerList.replaceChildren();
  const visibleRecommended = recommendedLayers.slice(0, resultLimit);
  const visibleOthers = otherLayers.slice(0, resultLimit - visibleRecommended.length);
  addLayerGroup('Empfohlen für Zivilschutz', visibleRecommended);
  addLayerGroup(query ? 'Weitere Treffer' : 'Weitere Kartenebenen', visibleOthers);
  const visible = visibleRecommended.length + visibleOthers.length;
  document.getElementById('result-count').textContent = filteredLayers.length
    ? `${visible} von ${filteredLayers.length} Ebenen angezeigt`
    : 'Keine Treffer. Versuche einen anderen Suchbegriff.';
  moreLayers.hidden = visible >= filteredLayers.length;
}

function addLayerGroup(title, layers) {
  if (!layers.length) return;
  const heading = document.createElement('h3');
  heading.textContent = title;
  layerList.append(heading);
  for (const layer of layers) {
    const row = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = layer.id;
    checkbox.checked = selectedLayerIds.has(layer.id);
    const name = document.createElement('span');
    name.textContent = layer.title || layer.id;
    const id = document.createElement('small');
    id.textContent = layer.id;
    name.append(id);
    row.title = layer.abstract || '';
    row.append(checkbox, name);
    layerList.append(row);
  }
}

function renderSelectedLayers() {
  selectedList.replaceChildren();
  for (const id of selectedLayerIds) {
    const title = availableLayers.find(layer => layer.id === id)?.title || id;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'secondary-btn';
    remove.textContent = title + ' ×';
    remove.setAttribute('aria-label', title + ' entfernen');
    remove.addEventListener('click', () => {
      selectedLayerIds.delete(id);
      renderSelectedLayers();
      renderLayerOptions();
      schedulePreview();
      (selectedList.querySelector('button') || layerFilterInput).focus();
    });
    selectedList.append(remove);
  }
  if (!selectedLayerIds.size) selectedList.textContent = 'Keine Ebene ausgewählt.';
}

function isPinnedTopLayer(layer) {
  return /^Landeskarte(n)?\b/i.test(layer.title || '');
}

function compareRecommendedLayers(left, right) {
  const leftPinned = isPinnedTopLayer(left);
  const rightPinned = isPinnedTopLayer(right);

  if (leftPinned && !rightPinned) {
    return -1;
  }
  if (!leftPinned && rightPinned) {
    return 1;
  }

  const leftIndex = RECOMMENDED_LAYER_IDS.indexOf(left.id);
  const rightIndex = RECOMMENDED_LAYER_IDS.indexOf(right.id);

  if (leftIndex !== -1 && rightIndex !== -1) {
    return leftIndex - rightIndex;
  }
  if (leftIndex !== -1) {
    return -1;
  }
  if (rightIndex !== -1) {
    return 1;
  }

  return left.title.localeCompare(right.title, 'de', { sensitivity: 'base' });
}

// ---------------------------------------------------------------------------
// Selection handling
// ---------------------------------------------------------------------------

function setScaleControls() {
  const fixed = Boolean(scaleInput.value);
  frameInputs.width.readOnly = fixed;
  for (const button of [useViewBtn, resetExtentBtn]) {
    button.disabled = fixed;
  }
}

function attachEvents() {
  titleInput.addEventListener('input', scheduleLink);
  document.getElementById('copy-link').addEventListener('click', copyLink);
  layerFilterInput.addEventListener('input', () => {
    resultLimit = 40;
    layerList.scrollTop = 0;
    renderLayerOptions();
  });

  moreLayers.addEventListener('click', () => {
    resultLimit += 40;
    renderLayerOptions();
  });
  layerList.addEventListener('change', event => {
    const checkbox = event.target;
    if (checkbox.checked) selectedLayerIds.add(checkbox.value);
    else selectedLayerIds.delete(checkbox.value);
    renderSelectedLayers();
    schedulePreview();
  });

  placeInput.addEventListener('change', showPlaceOrCurrentSelection);

  scaleInput.addEventListener('change', () => {
    setScaleControls();
    if (scaleInput.value) {
      selection.width = PRINT_LAYOUT.width * Number(scaleInput.value) / 1000;
      selection.height = PRINT_LAYOUT.height * Number(scaleInput.value) / 1000;
    }
    showPlaceOrCurrentSelection();
  });
  grayscaleInput.addEventListener('change', updatePreviewTone);
  opacityInput.addEventListener('input', updatePreviewTone);

  frameInputs.centerX.addEventListener('change', applySelectionInputs);
  frameInputs.centerY.addEventListener('change', applySelectionInputs);
  frameInputs.width.addEventListener('change', applySelectionInputs);

  useViewBtn.addEventListener('click', () => {
    selection = createSelectionFromBbox(boundsToBbox(map.getBounds()), {
      mode: 'fit',
    });
    renderSelection({ fitMap: false });
  });

  resetExtentBtn.addEventListener('click', () => {
    selection = createSelectionFromBbox(SWITZERLAND_BBOX, {
      mode: 'cover',
    });
    renderSelection({ fitMap: true });
  });

  shrinkFrameBtn.addEventListener('click', () => {
    stepFrame(-1);
  });

  growFrameBtn.addEventListener('click', () => {
    stepFrame(1);
  });

  generateBtn.addEventListener('click', () => downloadMap('zip'));
  pdfOnlyBtn.addEventListener('click', () => downloadMap('pdf'));
}

function showPlaceOrCurrentSelection() {
  const place = PLACE_PRESETS.find(item => item.name === placeInput.value);
  if (place) {
    selection = createSelectionFromBbox(place.bbox, { mode: 'cover' });
    if (scaleInput.value) {
      [selection.centerX, selection.centerY] = place.center;
    }
  }
  renderSelection({ fitMap: true, placeName: place?.name });
}

function applySelectionInputs(event) {
  const centerX = frameInputs.centerX.valueAsNumber;
  const centerY = frameInputs.centerY.valueAsNumber;
  const width = event.target === frameInputs.width ? frameInputs.width.valueAsNumber : selection.width;

  if ([centerX, centerY, width].some(value => Number.isNaN(value) || !Number.isFinite(value))) {
    return;
  }

  selection = {
    centerX,
    centerY,
    width: Math.max(MIN_FRAME_WIDTH_M, width),
    height: Math.max(MIN_FRAME_WIDTH_M, width) / MAP_RATIO,
    rotationDeg: 0,
  };
  renderSelection({ fitMap: false });
}

function stepFrame(direction) {
  const next = PRINT_LAYOUT.adjacentScale(selection.width, direction);
  if (!next) return;
  if (scaleInput.value) scaleInput.value = String(next);
  selection.width = PRINT_LAYOUT.widthAtScale(next);
  selection.height = PRINT_LAYOUT.height * next / 1000;
  renderSelection({ fitMap: true, placeName: placeInput.value });
}

function createSelectionFromBbox(bbox, options = {}) {
  const mode = options.mode || 'fit';
  const bboxWidth = bbox[2] - bbox[0];
  const bboxHeight = bbox[3] - bbox[1];
  const candidateWidth = mode === 'cover'
    ? Math.max(bboxWidth, bboxHeight * MAP_RATIO)
    : Math.min(bboxWidth, bboxHeight * MAP_RATIO);

  // A drawn rectangle or municipality must fit completely inside a covering frame.
  const widths = PRINT_LAYOUT.scales.map(scale => PRINT_LAYOUT.widthAtScale(scale));
  const snapped = mode === 'cover'
    ? widths.find(width => width >= candidateWidth)
    : widths.reverse().find(width => width <= candidateWidth);
  const width = scaleInput.value ? selection.width : Math.max(MIN_FRAME_WIDTH_M, snapped ?? candidateWidth);

  return {
    centerX: (bbox[0] + bbox[2]) / 2,
    centerY: (bbox[1] + bbox[3]) / 2,
    width,
    height: width / MAP_RATIO,
    rotationDeg: 0,
  };
}

function getSelectionCorners(selectionState) {
  const halfWidth = selectionState.width / 2;
  const halfHeight = selectionState.height / 2;
  return [
    [selectionState.centerX - halfWidth, selectionState.centerY + halfHeight],
    [selectionState.centerX + halfWidth, selectionState.centerY + halfHeight],
    [selectionState.centerX + halfWidth, selectionState.centerY - halfHeight],
    [selectionState.centerX - halfWidth, selectionState.centerY - halfHeight],
  ];
}

function getSelectionBoundingBbox(selectionState) {
  const corners = getSelectionCorners(selectionState);
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);

  return [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ];
}

function renderSelection(options = {}) {
  placeInput.value = options.placeName || '';
  const latLngs = getSelectionCorners(selection).map(([x, y]) => lv95ToLatLng(x, y));
  const bounds = L.latLngBounds(latLngs);

  if (!selectionRectangle) {
    selectionRectangle = L.polygon(latLngs, {
      color: '#0a5bc4',
      weight: 2,
      fillColor: '#0a5bc4',
      fillOpacity: 0.08,
      dashArray: '8 6',
    }).addTo(map);
  } else {
    selectionRectangle.setLatLngs(latLngs);
  }

  const centerLatLng = lv95ToLatLng(selection.centerX, selection.centerY);
  if (!selectionCenterMarker) {
    selectionCenterMarker = L.marker(centerLatLng, {
      draggable: true,
      icon: createHandleIcon('center-handle'),
      title: 'Druckrahmen verschieben',
    }).addTo(map);

    selectionCenterMarker.on('drag', event => {
      const [centerX, centerY] = latLngToLv95(event.target.getLatLng());
      selection.centerX = centerX;
      selection.centerY = centerY;
      renderSelection({ fitMap: false });
    });
  } else {
    selectionCenterMarker.setLatLng(centerLatLng);
  }

  if (scaleInput.value) {
    selectionCornerMarkers.forEach(marker => marker.remove());
    selectionCornerMarkers = [];
  } else {
    renderCornerHandles(latLngs);
  }
  schedulePreview();

  updateSelectionInputs();

  if (options.fitMap) {
    map.fitBounds(bounds.pad(0.35));
  }
}

function updateSelectionInputs() {
  frameInputs.centerX.value = Math.round(selection.centerX);
  frameInputs.centerY.value = Math.round(selection.centerY);
  frameInputs.width.value = Number(selection.width.toFixed(3));
  frameInputs.height.value = Number(selection.height.toFixed(3));

  const exact = PRINT_LAYOUT.exactScale(selection);
  const denominator = exact ?? Math.round(selection.width * 1000 / PRINT_LAYOUT.width);
  const scaleText = `Massstab ${exact ? '' : 'ca. '}1:${denominator.toLocaleString('de-CH')}`;
  const metres = (denominator / 100).toLocaleString('de-CH', { maximumFractionDigits: 2 });
  document.getElementById('map-print-scale').textContent = scaleText;
  selectionSummaryEl.textContent = `${scaleText} · 1 cm auf der Karte entspricht ${metres} m im Gelände (Druck bei 100 %).`;

  for (const [button, direction, label] of [[shrinkFrameBtn, -1, 'Kleiner'], [growFrameBtn, 1, 'Grösser']]) {
    const next = PRINT_LAYOUT.adjacentScale(selection.width, direction);
    button.disabled = next === undefined;
    button.textContent = next ? `${label} · 1:${next.toLocaleString('de-CH')}` : label;
  }
}

function renderCornerHandles(latLngs) {
  latLngs.forEach((latLng, index) => {
    if (!selectionCornerMarkers[index]) {
      const marker = L.marker(latLng, {
        draggable: true,
        icon: createHandleIcon('corner-handle'),
        title: 'Rahmenecke anpassen',
      }).addTo(map);

      marker.on('drag', event => {
        updateSelectionFromCornerDrag(index, event.target.getLatLng());
      });

      selectionCornerMarkers[index] = marker;
      return;
    }

    selectionCornerMarkers[index].setLatLng(latLng);
  });
}

function updateSelectionFromCornerDrag(cornerIndex, latLng) {
  const bbox = getSelectionBoundingBbox(selection);
  const corners = [
    [bbox[0], bbox[3]],
    [bbox[2], bbox[3]],
    [bbox[2], bbox[1]],
    [bbox[0], bbox[1]],
  ];
  const oppositeIndex = (cornerIndex + 2) % 4;
  const oppositeCorner = corners[oppositeIndex];
  const [draggedX, draggedY] = latLngToLv95(latLng);
  const deltaX = draggedX - oppositeCorner[0];
  const deltaY = draggedY - oppositeCorner[1];
  const draggedWidth = Math.max(Math.abs(deltaX), Math.abs(deltaY) * MAP_RATIO);
  const nextWidth = PRINT_LAYOUT.widthAtScale(PRINT_LAYOUT.closestScale(draggedWidth));
  const nextHeight = nextWidth / MAP_RATIO;
  const cornerSigns = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ];
  const [signX, signY] = cornerSigns[cornerIndex];
  const exactCornerX = oppositeCorner[0] + (signX * nextWidth);
  const exactCornerY = oppositeCorner[1] + (signY * nextHeight);

  selection = {
    ...selection,
    centerX: (oppositeCorner[0] + exactCornerX) / 2,
    centerY: (oppositeCorner[1] + exactCornerY) / 2,
    width: nextWidth,
    height: nextHeight,
  };

  renderSelection({ fitMap: false });
}

// ---------------------------------------------------------------------------
// Generate PDF
// ---------------------------------------------------------------------------

async function downloadMap(format) {
  const selectedLayers = Array.from(selectedLayerIds);
  if (selectedLayers.length === 0) {
    setStatus('error', 'Bitte mindestens einen Layer auswählen.');
    return;
  }

  const settings = currentSettings();
  updateLink();

  generateBtn.disabled = pdfOnlyBtn.disabled = true;
  setStatus('', format === 'zip' ? 'Karte und Etiketten werden erstellt …' : 'PDF wird erstellt …');

  try {
    const res = await fetch('/api/generate?format=' + format, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...settings,
        bbox: getSelectionBoundingBbox(selection),
        crs: 'EPSG:2056',
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || res.statusText);
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const contentDisposition = res.headers.get('Content-Disposition') || '';
    const nameMatch = contentDisposition.match(/filename="([^"]+)"/);
    anchor.href = url;
    anchor.download = nameMatch ? nameMatch[1] : 'karte.' + format;
    anchor.click();
    URL.revokeObjectURL(url);

    setStatus('ok', format === 'zip' ? 'ZIP mit Karte und Etiketten heruntergeladen.' : 'Karten-PDF heruntergeladen.');
  } catch (err) {
    setStatus('error', `Fehler: ${err.message}`);
  } finally {
    generateBtn.disabled = pdfOnlyBtn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setStatus(cls, message) {
  statusEl.className = cls;
  statusEl.textContent = message;
}

function updatePreviewTone() {
  scheduleLink();
  document.getElementById('opacity-control').hidden = !grayscaleInput.checked;
  document.getElementById('opacity-value').value = opacityInput.value + ' %';
  preview.style.filter = grayscaleInput.checked
    ? `grayscale(1) opacity(${opacityInput.value}%)`
    : '';
}

function schedulePreview() {
  scheduleLink();
  clearTimeout(previewTimer);
  const revision = ++previewRevision;
  preview.hidden = true;
  if (!selectedLayerIds.size) {
    previewStatus.textContent = 'Wähle eine Kartenebene für die Vorschau.';
    return;
  }
  previewStatus.textContent = 'Vorschau wird geladen …';
  previewTimer = setTimeout(() => {
    const params = new URLSearchParams({
      SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', CRS: 'EPSG:2056',
      LAYERS: [...selectedLayerIds].join(','), BBOX: getSelectionBoundingBbox(selection).join(','),
      WIDTH: '960', HEIGHT: String(Math.round(960 / MAP_RATIO)),
      STYLES: '', FORMAT: 'image/png', TRANSPARENT: 'FALSE',
    });
    const image = new Image();
    image.onload = () => {
      if (revision !== previewRevision) return;
      preview.src = image.src;
      preview.hidden = false;
      previewStatus.textContent = '';
    };
    image.onerror = () => {
      if (revision !== previewRevision) return;
      previewStatus.textContent = 'Die Kartenvorschau konnte nicht geladen werden.';
    };
    image.src = 'https://wms.geo.admin.ch/?' + params;
  }, 450);
}

function lv95ToLatLng(x, y) {
  const [lng, lat] = proj4('EPSG:2056', 'EPSG:4326', [x, y]);
  return L.latLng(lat, lng);
}

function latLngToLv95(latLng) {
  const [x, y] = proj4('EPSG:4326', 'EPSG:2056', [latLng.lng, latLng.lat]);
  return [x, y];
}

function boundsToBbox(bounds) {
  const southWest = bounds.getSouthWest();
  const northEast = bounds.getNorthEast();
  const [xmin, ymin] = latLngToLv95(southWest);
  const [xmax, ymax] = latLngToLv95(northEast);

  return [xmin, ymin, xmax, ymax];
}

function createHandleIcon(className) {
  return L.divIcon({
    className: '',
    html: `<div class="${className}"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}
