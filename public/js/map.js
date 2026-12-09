/** map.js — inisialisasi Leaflet, tema gelap/terang, marker pelabuhan. */

import { escapeHtml, fmtCoord } from './util.js';

const MAP_CENTER = [-7.185, 112.738];
const MAP_ZOOM = 13;

function roundScaleNum(num) {
  const pow10 = 10 ** Math.floor(Math.log10(num));
  let d = num / pow10;
  d = d >= 10 ? 10 : d >= 5 ? 5 : d >= 3 ? 3 : d >= 2 ? 2 : 1;
  return pow10 * d;
}

export function initMap() {
  const map = L.map('map', {
    center: MAP_CENTER,
    zoom: MAP_ZOOM,
    zoomControl: false,
  });
  L.control.zoom({ position: 'topleft' }).addTo(map);

  // OSM standar (gratis, tanpa API key) — di-darken via CSS filter
  const tileOSM = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
    className: 'tile-osm',
  }).addTo(map);

  const tileSat = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { attribution: '&copy; <a href="https://www.esri.com/">Esri</a>', maxZoom: 18 },
  );

  const portsLayer = L.layerGroup().addTo(map);
  const trailLayer = L.layerGroup().addTo(map);

  const legendEl = document.getElementById('legend');
  if (legendEl) {
    L.DomEvent.disableClickPropagation(legendEl);
    L.DomEvent.disableScrollPropagation(legendEl);
    const LegendControl = L.Control.extend({ onAdd: () => legendEl });
    new LegendControl({ position: 'bottomleft' }).addTo(map);
  }

  L.control.layers(
    { 'Peta Standar (OSM)': tileOSM, 'Citra Satelit': tileSat },
    { 'Pelabuhan / Terminal': portsLayer, 'Jejak Kapal': trailLayer },
    { position: 'bottomleft' },
  ).addTo(map);

  // Strip status konsol: koordinat kursor, zoom, jam UTC, datum
  const statusEl = L.DomUtil.create('div', 'flex items-center gap-2 rounded bg-slate-900/80 px-2 py-1 font-mono text-xs text-slate-200');
  statusEl.innerHTML = `
    <span>POS <b data-el="pos">--</b></span><span class="text-slate-500">|</span>
    <span>Z <b data-el="zoom">${MAP_ZOOM}</b></span><span class="text-slate-500">|</span>
    <span><b data-el="clock">--:--:--</b> UTC</span><span class="text-slate-500">|</span>
    <span>WGS-84</span>`;
  L.DomEvent.disableClickPropagation(statusEl);
  const StatusControl = L.Control.extend({ onAdd: () => statusEl });
  new StatusControl({ position: 'bottomright' }).addTo(map);

  // Skala jarak peta (metrik + mil laut) di atas strip status
  const scaleEl = L.DomUtil.create('div', 'map-scale');
  scaleEl.setAttribute('aria-label', 'Skala jarak peta');
  scaleEl.innerHTML = `
    <div class="map-scale-row"><span data-el="metricLabel"></span><div class="map-scale-bar" data-el="metricBar"></div></div>
    <div class="map-scale-row"><span data-el="nmLabel"></span><div class="map-scale-bar" data-el="nmBar"></div></div>`;
  L.DomEvent.disableClickPropagation(scaleEl);
  const ScaleControl = L.Control.extend({ onAdd: () => scaleEl });
  new ScaleControl({ position: 'bottomright' }).addTo(map);

  const metricLabel = scaleEl.querySelector('[data-el="metricLabel"]');
  const metricBar = scaleEl.querySelector('[data-el="metricBar"]');
  const nmLabel = scaleEl.querySelector('[data-el="nmLabel"]');
  const nmBar = scaleEl.querySelector('[data-el="nmBar"]');
  const updateScale = () => {
    const y = map.getSize().y / 2;
    const maxMeters = map.distance(
      map.containerPointToLatLng([0, y]),
      map.containerPointToLatLng([96, y]),
    );
    if (!maxMeters || !Number.isFinite(maxMeters)) return;
    const meters = roundScaleNum(maxMeters);
    metricBar.style.width = `${Math.round(96 * (meters / maxMeters))}px`;
    metricLabel.textContent = meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
    const maxNm = maxMeters / 1852;
    const nm = roundScaleNum(maxNm);
    nmBar.style.width = `${Math.round(96 * (nm / maxNm))}px`;
    nmLabel.textContent = `${Number(nm.toPrecision(2))} nm`;
  };
  updateScale();
  map.on('zoomend moveend resize', updateScale);

  const posEl = statusEl.querySelector('[data-el="pos"]');
  const zoomEl = statusEl.querySelector('[data-el="zoom"]');
  const clockEl = statusEl.querySelector('[data-el="clock"]');
  const fmtPos = (ll) => `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`;
  posEl.textContent = fmtPos(map.getCenter());
  map.on('mousemove', (e) => { posEl.textContent = fmtPos(e.latlng); });
  map.on('mouseout', () => { posEl.textContent = fmtPos(map.getCenter()); });
  map.on('zoomend', () => { zoomEl.textContent = map.getZoom(); });
  const tickClock = () => { clockEl.textContent = new Date().toISOString().slice(11, 19); };
  tickClock();
  setInterval(tickClock, 1000);

  const mapEl = document.getElementById('map');
  const setDark = (on) => mapEl.classList.toggle('map-dark', on);

  async function loadPorts() {
    try {
      const res = await fetch('/api/ports');
      if (!res.ok) return;
      const json = await res.json();
      portsLayer.clearLayers();

      for (const port of json.data || []) {
        const lat = parseFloat(port.lat);
        const lon = parseFloat(port.lon);
        if (isNaN(lat) || isNaN(lon)) continue;

        const icon = L.divIcon({
          className: 'port-marker-wrapper',
          html: `<div class="port-marker-pin" title="${escapeHtml(port.name)}">
                   <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                     <circle cx="12" cy="5" r="3"/>
                     <line x1="12" y1="8" x2="12" y2="22"/>
                     <path d="M5 12H2a10 10 0 0 0 20 0h-3"/>
                   </svg>
                 </div>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
          popupAnchor: [0, -16],
        });

        L.marker([lat, lon], { icon })
          .bindPopup(`
            <div class="popup-title">${escapeHtml(port.name)}</div>
            <div class="popup-type ferry">PELABUHAN / TERMINAL</div>
            <div class="popup-divider"></div>
            <div class="popup-row"><span class="popup-row-label">Latitude</span><span class="popup-row-value">${fmtCoord(lat)}°</span></div>
            <div class="popup-row"><span class="popup-row-label">Longitude</span><span class="popup-row-value">${fmtCoord(lon)}°</span></div>
          `)
          .addTo(portsLayer);
      }
    } catch (err) {
      console.warn('Gagal memuat pelabuhan:', err);
    }
  }

  return { map, setDark, loadPorts, trailLayer };
}