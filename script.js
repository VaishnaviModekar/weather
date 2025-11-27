/* ===========================
  Weather Now — Full Dashboard
  Open-Meteo (no API key)
   - search/autocomplete (geocoding)
   - hourly (24h), daily (7d)
   - sunrise/sunset, UV index
   - units switching (C/F, km/h↔mph, mm↔in)
   - geolocation fallback + last place in localStorage
   - network detection
  =========================== */

/* CONFIG */
const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

/* UNIT STATE */
const unitsState = { temp: "c", wind: "kmh", precip: "mm" };

/* APP STATE */
const state = {
  place: null,
  hourly: [],
  daily: [],
  timezone: "UTC",
  currentIdx: 0,
  solar: { sunrise: null, sunset: null },
  uv: null
};

/* DOM */
const searchInput = document.getElementById("search-input");
const searchBtn = document.getElementById("search-btn");
const suggestionsBox = document.getElementById("search-suggestions");
const statusMessage = document.getElementById("status-message");
const networkBanner = document.getElementById("network-banner");

const locationName = document.getElementById("location-name");
const dateText = document.getElementById("date-text");
const currentIcon = document.getElementById("current-icon");
const mainTemp = document.getElementById("main-temp");
const currentDesc = document.getElementById("current-desc");
const feelsLikeEl = document.getElementById("feels-like");
const humidityEl = document.getElementById("humidity");
const windEl = document.getElementById("wind");
const precipitationEl = document.getElementById("precipitation");
const sunriseEl = document.getElementById("sunrise");
const sunsetEl = document.getElementById("sunset");
const uvEl = document.getElementById("uv-index");

const hourlyList = document.getElementById("hourly-list");
const hourlyCity = document.getElementById("hourly-city");
const dailyRow = document.getElementById("daily-row");

const unitsBtn = document.getElementById("units-btn");
const unitsMenu = document.getElementById("units-menu");
const unitButtons = unitsMenu.querySelectorAll(".dropdown-item");

/* HELPERS */
function showStatus(msg, isError = false) {
  if (!msg) {
    statusMessage.classList.add("hidden");
    statusMessage.textContent = "";
    statusMessage.classList.remove("error");
    return;
  }
  statusMessage.textContent = msg;
  statusMessage.classList.remove("hidden");
  if (isError) statusMessage.classList.add("error");
  else statusMessage.classList.remove("error");
}
function showNetwork() { networkBanner.classList.remove("hidden"); }
function hideNetwork() { networkBanner.classList.add("hidden"); }

if (!navigator.onLine) showNetwork();
window.addEventListener("online", hideNetwork);
window.addEventListener("offline", showNetwork);

/* conversions */
const toF = c => (c * 9) / 5 + 32;
const kmhToMph = k => k / 1.609344;
const mmToIn = mm => mm / 25.4;

function formatTemp(c) {
  return unitsState.temp === "c" ? `${Math.round(c)}°` : `${Math.round(toF(c))}°`;
}
function formatWind(kmh) {
  return unitsState.wind === "kmh" ? `${Math.round(kmh)} km/h` : `${Math.round(kmhToMph(kmh))} mph`;
}
function formatPrecip(mm) {
  return unitsState.precip === "mm" ? `${mm.toFixed(1)} mm` : `${mmToIn(mm).toFixed(2)} in`;
}

/* weather code mapping (WMO) */
function weatherEmoji(code, isDay = true) {
  if (code === 0) return isDay ? "☀" : "🌙";
  if (code === 1 || code === 2) return "⛅";
  if (code === 3) return "☁";
  if (code >= 45 && code <= 48) return "🌫";
  if (code >= 51 && code <= 67) return "🌦";
  if (code >= 71 && code <= 77) return "❄";
  if (code >= 80 && code <= 82) return "🌧";
  if (code >= 85 && code <= 86) return "❄";
  if (code >= 95) return "⛈";
  return "🌡";
}
function weatherDescription(code) {
  if (code === 0) return "Clear";
  if (code === 1) return "Mainly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code >= 45 && code <= 48) return "Fog";
  if (code >= 51 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code >= 85 && code <= 86) return "Snow showers";
  if (code >= 95) return "Thunderstorm";
  return "Weather";
}

/* format times */
function formatTimeISO(iso, tz) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function formatDayISO(iso) {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString([], { weekday: "short" });
}

/* GEO & FORECAST calls */
async function geocode(q) {
  const url = `${GEO_URL}?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Geocoding failed");
  const data = await res.json();
  if (!data.results) return [];
  return data.results.map(r => ({
    name: r.name,
    country: r.country,
    lat: r.latitude,
    lon: r.longitude,
    timezone: r.timezone
  }));
}

async function fetchForecast(lat, lon, timezone = "UTC") {
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    timezone,
    hourly: "temperature_2m,apparent_temperature,precipitation,weathercode,windspeed_10m,relativehumidity_2m,uv_index",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,weathercode,sunrise,sunset,uv_index_max",
    forecast_days: 7
  });
  const url = `${FORECAST_URL}?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Forecast fetch failed");
  const data = await res.json();

  const hourly = [];
  const times = data.hourly.time || [];
  for (let i = 0; i < times.length; i++) {
    hourly.push({
      time: times[i],
      temp_c: data.hourly.temperature_2m[i],
      feels_c: (data.hourly.apparent_temperature && data.hourly.apparent_temperature[i]) || data.hourly.temperature_2m[i],
      precip_mm: data.hourly.precipitation[i] || 0,
      code: data.hourly.weathercode[i],
      wind_kmh: data.hourly.windspeed_10m ? data.hourly.windspeed_10m[i] : 0,
      humidity: data.hourly.relativehumidity_2m ? data.hourly.relativehumidity_2m[i] : null,
      uv: data.hourly.uv_index ? data.hourly.uv_index[i] : null
    });
  }

  const daily = [];
  const days = data.daily.time || [];
  for (let i = 0; i < days.length; i++) {
    daily.push({
      date: days[i],
      max_c: data.daily.temperature_2m_max[i],
      min_c: data.daily.temperature_2m_min[i],
      precip_mm: data.daily.precipitation_sum ? data.daily.precipitation_sum[i] : 0,
      code: data.daily.weathercode ? data.daily.weathercode[i] : 0,
      sunrise: data.daily.sunrise ? data.daily.sunrise[i] : null,
      sunset: data.daily.sunset ? data.daily.sunset[i] : null,
      uv_max: data.daily.uv_index_max ? data.daily.uv_index_max[i] : null
    });
  }

  return {
    hourly,
    daily,
    timezone: data.timezone || timezone,
    solar: { sunrise: data.daily.sunrise ? data.daily.sunrise[0] : null, sunset: data.daily.sunset ? data.daily.sunset[0] : null }
  };
}

/* RENDER FUNCTIONS */
function renderCurrent() {
  if (!state.place || !state.hourly.length) return;
  const now = new Date();
  const idx = state.hourly.findIndex(h => new Date(h.time) >= now);
  state.currentIdx = idx >= 0 ? idx : 0;
  const cur = state.hourly[state.currentIdx];

  locationName.textContent = `${state.place.name}, ${state.place.country}`;
  dateText.textContent = new Date(cur.time).toLocaleString([], { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  mainTemp.textContent = unitsState.temp === "c" ? Math.round(cur.temp_c) : Math.round(toF(cur.temp_c));
  currentIcon.textContent = weatherEmoji(cur.code);
  currentDesc.textContent = weatherDescription(cur.code);

  feelsLikeEl.textContent = formatTemp(cur.feels_c);
  humidityEl.textContent = cur.humidity !== null ? `${Math.round(cur.humidity)}%` : "—";
  windEl.textContent = formatWind(cur.wind_kmh);
  precipitationEl.textContent = formatPrecip(cur.precip_mm);

  // sunrise/sunset/uv from daily[0] if present
  if (state.daily && state.daily[0]) {
    const d0 = state.daily[0];
    sunriseEl.textContent = d0.sunrise ? formatTimeISO(d0.sunrise) : "—";
    sunsetEl.textContent = d0.sunset ? formatTimeISO(d0.sunset) : "—";
    uvEl.textContent = d0.uv_max !== null && d0.uv_max !== undefined ? `${d0.uv_max}` : "—";
  } else {
    sunriseEl.textContent = "—";
    sunsetEl.textContent = "—";
    uvEl.textContent = "—";
  }
}

function renderHourly() {
  hourlyList.innerHTML = "";
  hourlyCity.textContent = state.place ? `${state.place.name}` : "";
  if (!state.hourly.length) return;

  const start = state.currentIdx;
  const slice = state.hourly.slice(start, start + 24);

  slice.forEach(h => {
    const row = document.createElement("div");
    row.className = "hour-row";

    const left = document.createElement("div");
    left.className = "hour-left";

    const time = document.createElement("span");
    time.className = "hour-time";
    time.textContent = new Date(h.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    const icon = document.createElement("span");
    icon.className = "hour-icon";
    icon.textContent = weatherEmoji(h.code);

    left.appendChild(time);
    left.appendChild(icon);

    const temp = document.createElement("span");
    temp.className = "hour-temp";
    temp.textContent = formatTemp(h.temp_c);

    row.appendChild(left);
    row.appendChild(temp);
    hourlyList.appendChild(row);
  });
}

function renderDaily() {
  dailyRow.innerHTML = "";
  state.daily.slice(0, 7).forEach(d => {
    const card = document.createElement("div");
    card.className = "day-card";

    const name = document.createElement("div");
    name.className = "day-name";
    name.textContent = formatDayISO(d.date);

    const icon = document.createElement("div");
    icon.className = "day-icon";
    icon.textContent = weatherEmoji(d.code);

    const temps = document.createElement("div");
    temps.className = "day-temps";
    temps.innerHTML = `<span>${formatTemp(d.max_c)}</span> / <span>${formatTemp(d.min_c)}</span>`;

    const sun = document.createElement("div");
    sun.style.fontSize = "12px";
    sun.style.color = "var(--text-soft)";
    sun.style.marginTop = "8px";
    sun.innerHTML = d.sunrise && d.sunset ? `☀ ${formatTimeISO(d.sunrise)} • 🌇 ${formatTimeISO(d.sunset)}` : "";

    card.appendChild(name);
    card.appendChild(icon);
    card.appendChild(temps);
    card.appendChild(sun);
    dailyRow.appendChild(card);
  });
}

function renderAll() {
  renderCurrent();
  renderHourly();
  renderDaily();
}

/* SEARCH & SUGGESTIONS */
let suggestTimer = null;
searchInput.addEventListener("input", () => {
  clearTimeout(suggestTimer);
  const q = searchInput.value.trim();
  if (!q) { suggestionsBox.classList.add("hidden"); return; }
  suggestTimer = setTimeout(() => showSuggestions(q), 260);
});

async function showSuggestions(q) {
  try {
    const results = await geocode(q);
    suggestionsBox.innerHTML = "";
    if (!results.length) { suggestionsBox.classList.add("hidden"); return; }
    results.forEach(r => {
      const btn = document.createElement("button");
      btn.className = "suggestion-item";
      btn.textContent = `${r.name}, ${r.country}`;
      btn.onclick = () => { searchInput.value = `${r.name}, ${r.country}`; suggestionsBox.classList.add("hidden"); loadPlace(r); };
      suggestionsBox.appendChild(btn);
    });
    suggestionsBox.classList.remove("hidden");
  } catch (e) {
    suggestionsBox.classList.add("hidden");
  }
}

searchBtn.addEventListener("click", () => {
  const q = searchInput.value.trim();
  if (!q) return;
  performSearch(q);
});
searchInput.addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); const q = searchInput.value.trim(); if (q) performSearch(q); }
});

async function performSearch(q) {
  try {
    showStatus("Searching...");
    const results = await geocode(q);
    if (!results.length) { showStatus("No matches found.", true); setTimeout(()=>showStatus(""),1800); return; }
    const pick = results[0];
    searchInput.value = `${pick.name}, ${pick.country}`;
    suggestionsBox.classList.add("hidden");
    await loadPlace(pick);
    showStatus("");
  } catch (err) {
    showStatus("Search failed.", true);
    setTimeout(()=>showStatus(""),1800);
  }
}

/* load place -> forecast -> render */
async function loadPlace(place) {
  try {
    showStatus("Loading forecast…");
    const forecast = await fetchForecast(place.lat, place.lon, place.timezone || "UTC");
    state.place = { ...place };
    state.hourly = forecast.hourly;
    state.daily = forecast.daily;
    state.timezone = forecast.timezone || place.timezone || "UTC";
    state.solar = forecast.solar || {};
    localStorage.setItem("weathernow_place", JSON.stringify(state.place));
    renderAll();
    showStatus("");
  } catch (e) {
    console.error(e);
    showStatus("Could not load forecast.", true);
  }
}

/* UNITS MENU */
unitsBtn.addEventListener("click", () => unitsMenu.classList.toggle("hidden"));
unitButtons.forEach(btn => {
  btn.addEventListener("click", () => {
    if (btn.dataset.temp) unitsState.temp = btn.dataset.temp;
    if (btn.dataset.wind) unitsState.wind = btn.dataset.wind;
    if (btn.dataset.precip) unitsState.precip = btn.dataset.precip;

    document.querySelectorAll("#units-menu .dropdown-item").forEach(i => i.classList.remove("active"));
    document.querySelectorAll('#units-menu [data-temp]').forEach(i => { if (i.dataset.temp === unitsState.temp) i.classList.add("active"); });
    document.querySelectorAll('#units-menu [data-wind]').forEach(i => { if (i.dataset.wind === unitsState.wind) i.classList.add("active"); });
    document.querySelectorAll('#units-menu [data-precip]').forEach(i => { if (i.dataset.precip === unitsState.precip) i.classList.add("active"); });

    renderAll();
    unitsMenu.classList.add("hidden");
  });
});

/* INIT: try last place, else geolocate, else fallback */
async function init() {
  const last = localStorage.getItem("weathernow_place");
  if (last) {
    try { const parsed = JSON.parse(last); await loadPlace(parsed); return; } catch(e) {}
  }

  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(async pos => {
      try {
        const lat = pos.coords.latitude, lon = pos.coords.longitude;
        const res = await fetch(`${GEO_URL}?latitude=${lat}&longitude=${lon}&count=1`);
        const data = await res.json();
        if (data && data.results && data.results[0]) {
          const r = data.results[0];
          const place = { name: r.name, country: r.country, lat, lon, timezone: r.timezone };
          await loadPlace(place);
          localStorage.setItem("weathernow_place", JSON.stringify(place));
          return;
        }
      } catch (err) { /* ignore */ }
      await fallback();
    }, async () => await fallback(), { timeout: 6000 });
  } else {
    await fallback();
  }
}
async function fallback() {
  const berlin = { name: "Berlin", country: "DE", lat: 52.52, lon: 13.405, timezone: "Europe/Berlin" };
  await loadPlace(berlin);
}

/* start */
init();
