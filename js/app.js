{
  // Belgische wegen: één straat, een tijdslijn en historische kaartlagen.
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  // Lambert 72 (EPSG:31370) -> WGS84, voor het Vlaams adressenregister.
  proj4.defs('EPSG:31370', '+proj=lcc +lat_0=90 +lon_0=4.36748666666667 +lat_1=51.1666672333333 +lat_2=49.8333339 +x_0=150000.013 +y_0=5400088.438 +ellps=intl +towgs84=-106.8686,52.2978,-103.7239,0.3366,-0.457,1.8422,-1.2747 +units=m +no_defs');

  const state = { layers: [], idx: 0, street: null, wms: null, opacity: 1, markers: {}, coords: {}, line: null };

  const map = L.map('map', { zoomControl: true }).setView([50.967, 4.183], 15);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers'
  }).addTo(map);

  const cache = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* geen opslag */ } }
  };

  // ---- Kaartlagen ----
  function showLayer(i) {
    state.idx = Math.max(0, Math.min(state.layers.length - 1, i));
    const l = state.layers[state.idx];
    if (state.wms) map.removeLayer(state.wms);
    state.wms = L.tileLayer.wms(l.url, {
      layers: l.layer, format: 'image/png', transparent: true, version: '1.3.0',
      opacity: state.opacity, maxZoom: 20, attribution: l.attribution
    }).addTo(map);
    state.wms.on('tileerror', () => { $('layerAttr').textContent = l.attribution + ' — deze laag laadt niet (geen dekking of dienst onbereikbaar).'; });
    $('slider').value = state.idx;
    $('layerName').textContent = l.label;
    $('layerPeriod').textContent = l.period;
    $('layerAttr').textContent = 'Bron: ' + l.attribution;
  }

  // Kaartlaag die het best past bij een jaar: de recentste die op dat moment al bestond.
  function layerForYear(year) {
    let best = 0;
    state.layers.forEach((l, i) => { if (l.from <= year) best = i; });
    return best;
  }

  // ---- Adressen en straat ----
  async function geocode(p, muni) {
    const key = 'bw-geo:' + muni + ':' + p.street + ':' + p.number;
    const hit = cache.get(key);
    if (hit) return hit;
    const u = 'https://api.basisregisters.vlaanderen.be/v2/adresmatch?' + new URLSearchParams({ gemeentenaam: muni, straatnaam: p.street, huisnummer: p.number });
    const r = await fetch(u, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('adresmatch ' + r.status);
    const j = await r.json();
    const m = (j.adresMatches || [])[0];
    const gml = m && m.adresPositie && m.adresPositie.geometrie && m.adresPositie.geometrie.gml;
    const pos = gml && gml.match(/<gml:pos>\s*([\d.]+)\s+([\d.]+)\s*<\/gml:pos>/);
    if (!pos) throw new Error('geen positie');
    const [lon, lat] = proj4('EPSG:31370', 'WGS84', [parseFloat(pos[1]), parseFloat(pos[2])]);
    const out = [lat, lon];
    cache.set(key, out);
    return out;
  }

  async function drawStreet(s) {
    const key = 'bw-osm:' + s.id;
    let ways = cache.get(key);
    if (!ways) {
      const q = '[out:json][timeout:25];area["name"="' + s.municipality + '"]["boundary"="administrative"]->.a;way(area.a)["highway"]["name"="' + s.osmName + '"];out geom;';
      const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q) });
      if (!r.ok) throw new Error('overpass ' + r.status);
      const j = await r.json();
      ways = j.elements.filter((e) => e.geometry).map((e) => e.geometry.map((g) => [g.lat, g.lon]));
      cache.set(key, ways);
    }
    if (!ways.length) return;
    state.line = L.polyline(ways, { color: '#a8322a', weight: 6, opacity: 0.85 }).addTo(map);
    state.line.bindTooltip(s.name + ' (huidig tracé, OpenStreetMap)');
    map.fitBounds(state.line.getBounds(), { padding: [20, 20] });
    setStreetLinks(state.line.getBounds().getCenter());
  }

  function setStreetLinks(c) {
    const lat = c.lat.toFixed(6), lon = c.lng.toFixed(6);
    const ul = $('links');
    const add = (title, url) => { const li = el('li'); const a = el('a', null, title); a.href = url; a.rel = 'noopener'; li.append(a); ul.prepend(li); };
    add('Mapillary: open straatbeelden hier', 'https://www.mapillary.com/app/?lat=' + lat + '&lng=' + lon + '&z=17');
    add('Google Street View hier (gebruik het tijdsschuifje voor oudere opnames)', 'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' + lat + ',' + lon);
  }

  function pinIcon(on) { return L.divIcon({ className: '', html: '<div class="pin' + (on ? ' on' : '') + '"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }); }

  async function placeMarkers(s) {
    for (const [id, p] of Object.entries(s.places || {})) {
      try {
        const ll = p.latlon || await geocode(p, s.municipality);
        state.coords[id] = ll;
        const label = p.label + (p.street ? ' — ' + p.street + (p.number ? ' ' + p.number : '') : '') + (p.approximate ? ' (benaderd)' : '');
        state.markers[id] = L.marker(ll, { icon: pinIcon(false), title: label }).addTo(map).bindPopup(label.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'));
      } catch (e) { console.warn('Adres niet gevonden', p, e); }
    }
  }

  // ---- Tijdslijn ----
  function renderTimeline(s) {
    const ol = $('timeline');
    ol.textContent = '';
    const events = [...s.events].sort((a, b) => (a.year - b.year) || (a.date || '').localeCompare(b.date || ''));
    for (const ev of events) {
      const li = el('li', 'event' + (ev.type === 'kaart' ? ' kaart' : ''));
      li.tabIndex = 0;
      li.dataset.id = ev.id;
      const isMap = ev.type === 'kaart';
      const when = el('div', 'when', isMap ? ev.dateLabel : String(ev.year));
      if (!isMap && ev.dateLabel && ev.dateLabel !== String(ev.year)) when.append(el('small', null, ev.dateLabel));
      const body = el('div');
      body.append(el('h3', null, ev.title), el('p', null, ev.text));
      const meta = el('div', 'meta');
      meta.append(el('span', 'badge ' + ev.certainty, ev.certainty === 'kaart' ? 'kaartmoment' : ev.certainty));
      if (ev.place && s.places[ev.place]) meta.append(document.createTextNode(' ' + s.places[ev.place].label));
      body.append(meta);
      const src = el('ul', 'src');
      for (const so of ev.sources || []) {
        const item = el('li');
        const a = el('a', null, so.title);
        a.href = so.url; a.rel = 'noopener';
        a.addEventListener('click', (e) => e.stopPropagation());
        item.append(a, document.createTextNode(' — ' + so.publisher + (so.accessed ? ', geraadpleegd ' + so.accessed : '')));
        src.append(item);
      }
      body.append(el('div', 'meta', 'Bronnen'), src);
      li.append(when, body);
      const go = () => selectEvent(ev, li);
      li.addEventListener('click', go);
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      ol.append(li);
    }
  }

  function selectEvent(ev, li) {
    document.querySelectorAll('.event.active').forEach((n) => n.classList.remove('active'));
    li.classList.add('active');
    const i = ev.layer ? state.layers.findIndex((l) => l.id === ev.layer) : layerForYear(ev.year);
    showLayer(i < 0 ? layerForYear(ev.year) : i);
    Object.entries(state.markers).forEach(([id, m]) => m.setIcon(pinIcon(id === ev.place)));
    if (ev.place && state.coords[ev.place]) map.setView(state.coords[ev.place], 18);
    else if (state.line) map.fitBounds(state.line.getBounds(), { padding: [20, 20] });
    $('map').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---- Laden ----
  async function loadStreet(entry) {
    const s = await (await fetch(entry.file)).json();
    state.street = s;
    document.title = s.name + ', ' + s.municipality + ' — Belgische wegen';
    $('muni').textContent = s.municipality + (s.postcode ? ' (' + s.postcode + ')' : '');
    $('title').textContent = s.name;
    if (s.subtitle) $('title').append(el('span', 'alias', s.subtitle));
    else if (s.aliases && s.aliases.length) $('title').append(el('span', 'alias', 'ook gekend als ' + s.aliases.join(', ')));
    $('summary').textContent = s.summary;
    $('updated').textContent = 'Laatst bijgewerkt: ' + s.updated;
    const q = $('questions'); q.textContent = '';
    (s.openQuestions || []).forEach((t) => q.append(el('li', null, t)));
    const ul = $('links'); ul.textContent = '';
    (s.links || []).forEach((l) => { const li = el('li'); const a = el('a', null, l.title); a.href = l.url; a.rel = 'noopener'; li.append(a); ul.append(li); });
    if (s.fallbackCenter) map.setView(s.fallbackCenter, 15);
    renderTimeline(s);
    drawStreet(s).catch((e) => { console.warn('Straattracé niet geladen', e); setStreetLinks(L.latLng(s.fallbackCenter)); });
    placeMarkers(s);
  }

  async function init() {
    const [layers, streets] = await Promise.all([fetch('data/layers.json').then((r) => r.json()), fetch('data/streets.json').then((r) => r.json())]);
    state.layers = layers;
    const slider = $('slider');
    slider.max = layers.length - 1;
    slider.addEventListener('input', () => showLayer(+slider.value));
    $('prev').addEventListener('click', () => showLayer(state.idx - 1));
    $('next').addEventListener('click', () => showLayer(state.idx + 1));
    $('opacity').addEventListener('input', (e) => { state.opacity = e.target.value / 100; if (state.wms) state.wms.setOpacity(state.opacity); });
    document.addEventListener('keydown', (e) => {
      if (e.target.closest('input,select')) return;
      if (e.key === 'ArrowLeft') showLayer(state.idx - 1);
      if (e.key === 'ArrowRight') showLayer(state.idx + 1);
    });
    showLayer(0);

    const sel = $('street');
    streets.forEach((s) => { const o = el('option', null, s.name + ', ' + s.municipality); o.value = s.id; sel.append(o); });
    const pick = () => streets.find((s) => s.id === location.hash.slice(1)) || streets[0];
    sel.addEventListener('change', () => { location.hash = sel.value; });
    window.addEventListener('hashchange', () => location.reload());
    const start = pick();
    sel.value = start.id;
    await loadStreet(start);
  }

  init().catch((e) => { $('title').textContent = 'Er liep iets mis bij het laden'; console.error(e); });
}
