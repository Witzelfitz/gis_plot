# gis_plot

Local web application for printing **Zivilschutz GIS maps** from the Swiss Federal Geoportal ([map.geo.admin.ch](https://map.geo.admin.ch)) as print-ready **A0 landscape PDFs** (1189 × 841 mm).

Fork of [`GentleBillow/gis_plot`](https://github.com/GentleBillow/gis_plot), extended with a Node.js-only runtime, interactive map-based extent selection, and usability improvements for Zivilschutz workflows.

---

## Features

- Browse all WMS layers available on `wms.geo.admin.ch`
- Choose the print extent interactively on a Leaflet map with an OpenStreetMap background
- Choose a fixed print scale or resize the frame freely
- Keep frequently used Zivilschutz layers pinned at the top of the selection
- Select one or more layers and define a map extent in Swiss LV95 (EPSG:2056)
- Generates an A0 PDF with optional title, north arrow, scale bar, and print date
- Preview the selected layers from the federal WMS and adjust grayscale map opacity before export

---

## Requirements

- Node.js 18+
- Internet access to `wms.geo.admin.ch`

---

## Installation

```bash
git clone https://github.com/Witzelfitz/gis_plot.git
cd gis_plot
npm install
```

---

## Usage

### Web app (recommended)

```bash
npm start
```

Open [http://localhost:1726](http://localhost:1726) in your browser.

1. Search the layer catalogue and tick the base map first, followed by any overlays. Selection persists across searches.
2. Choose a municipality under **Ortsansicht** or position the blue centre marker manually. At a free scale, each preset covers the municipal extent. At a fixed scale, the frame moves to the municipality’s LV95 reference point and keeps its dimensions. Drawn frames snap to standard print scales. Use the smaller/larger frame buttons to step through the scales, or enter a custom width of at least 50 m.
3. Check the map preview. Enable grayscale and reduce map opacity to lighten dark features. The preview uses a lower WMS resolution, so labels and level of detail can differ from the PDF.
4. Enter an optional title and click **Karte + QR-Etiketten als ZIP** for the A0 map and one A4 sheet for [Q-Connect KF10659](https://q-designer.q-connect.com/product/kf10659/). Each of the eight 105 × 74 mm labels has two complete QR stickers. Cut along the horizontal dashed line to obtain 16 stickers, each 105 × 37 mm. Print the labels at 100% / actual size. **Nur Karten-PDF** downloads just the map.
5. Print on A0 landscape at **100% / actual size**. The map occupies up to 1149 × 801 mm inside 20 mm margins. At 1:5000 this covers 5745 × 4005 m in LV95. The title fits in the top margin.

The complete application stack now runs in Node.js: Express routes, request validation middleware, WMS access, tile stitching, and A0 PDF rendering.

---

## API reference

### `GET /api/layers`

Returns a JSON array of all available WMS layers.

```json
[
  { "id": "ch.babs.kulturgueter", "title": "Kulturgüter", "abstract": "..." },
  ...
]
```

### `POST /api/generate`

Generates and streams an A0 PDF.

**Request body:**

```json
{
  "layers": ["ch.babs.kulturgueter"],
  "bbox": [2480000, 1070000, 2840000, 1300000],
  "printArea": {
    "centerX": 2660000,
    "centerY": 1185000,
    "width": 22000,
    "height": 15563.5,
    "rotationDeg": 0
  },
  "crs": "EPSG:2056",
  "title": "Zivilschutz Übersicht Schweiz"
}
```

| Field | Type | Description |
|---|---|---|
| `layers` | `string[]` | One or more WMS layer IDs (required) |
| `bbox` | `number[4]` | Axis-aligned bounding box in `crs` units (required for compatibility; UI sends it automatically) |
| `printArea` | `object` | Fixed A0 landscape frame with `centerX`, `centerY`, `width`, `height`, `rotationDeg` (`0` in the current UI) |
| `crs` | `string` | Coordinate reference system (default: `EPSG:2056`) |
| `scale` | `number` | Optional fixed denominator (100, 500, 1000, 2000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000). Requires an LV95 print area. The server uses its centre and calculates width and height from the scale. |
| `grayscale` | `boolean` | Convert map imagery to grayscale (default false). |
| `opacity` | `number` | Grayscale map opacity on white paper, integer from 0 to 100 (default 100). |
| `brightness` | `number` | Legacy grayscale brightness in percent, integer from 50 to 150 (default 100). |
| `title` | `string` | Optional title printed on the map |

**Response:** `application/pdf` by default. For a shareable LV95 print area, `?format=zip` returns the map PDF and its matching A4 label PDF as `application/zip`.

---

## Default bounding boxes (LV95 / EPSG:2056)

| Area | xmin | ymin | xmax | ymax |
|---|---|---|---|---|
| Whole Switzerland | 2480000 | 1070000 | 2840000 | 1300000 |
| Bern (city) | 2590000 | 1195000 | 2610000 | 1210000 |
| Zürich (city) | 2676000 | 1240000 | 2690000 | 1252000 |
| Geneva (city) | 2492000 | 1113000 | 2506000 | 1123000 |

---

## Data source

The place menu covers the 16 municipalities of the St.Gallen–Bodensee civil protection region. Preset coordinates are bundled with the frontend. [RZSO St. Gallen–Bodensee member municipalities](https://rzso-sgb.ch/) · [Federal municipality search in LV95](https://api3.geo.admin.ch/rest/services/api/SearchServer?type=locations&origins=gg25&searchText=St.%20Gallen&sr=2056).

Map data © [swisstopo](https://www.swisstopo.admin.ch/) via [wms.geo.admin.ch](https://wms.geo.admin.ch/).
Usage is free for public geodata. See [geo.admin.ch terms of use](https://www.geo.admin.ch/en/geo-services/geo-services/terms-of-use.html).

## GitHub About

Suggested repository description:
`Node.js web app for generating A0 Zivilschutz GIS PDFs from geo.admin.ch with interactive map-based extent selection.`

## Map links and margin coordinates

**Kartenlink kopieren** copies the current view. The URL fragment preserves the LV95 print frame, fixed or free scale, ordered layers, title, municipality, grayscale and opacity, and the overview map position. Reopening the link loads these settings against the current WMS data.

The A0 export marks LV95 easting on the top and bottom edges and northing on the left and right. All values are metres and use the actual exported bounding box. The PDF includes a clickable QR code for the map view. Its destination defaults to `https://maps.zssg.app/` and can be configured with `PUBLIC_APP_URL`. New QR codes on maps and adhesive labels share a short URL under `/k/` that opens an immutable snapshot in `MAP_LINK_DIR` (default `~/.local/share/gis_plot/links`). Retain this directory across deployments and include it in hosting backups to preserve printed short links.
