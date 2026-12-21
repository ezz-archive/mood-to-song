const FILTER_OPTIONS = {
  time: ["Any", "Morning", "Afternoon", "Evening", "Late Night"],
  weather: ["Any", "Sunny", "Cloudy / Overcast", "Rainy", "Cold / Windy"],
  feeling: ["Any", "Sad / Melancholic", "Happy / Uplifted", "Chill / Calm"],
  pace: ["Any", "Slow-burn", "Steady", "Brisk"]
};

const SORT_OPTIONS = [
  { value: "match", label: "Best Match" },
  { value: "known", label: "Most Popular (Known)" },
  { value: "niche", label: "Least Popular (Niche)" }
];

const DISALLOWED_FEELING_GENRE = {
  "Sad / Melancholic": ["Happy Rock"],
  "Happy / Uplifted": ["Slowcore & Sadcore", "Sadcore"]
};

const state = {
  time: "Any",
  weather: "Any",
  feeling: "Any",
  pace: "Any",
  sortBy: "match"
};

let songs = [];
let rawSongCount = 0;
let loadError = "";
let currentPicks = [];
let currentIndex = 0;

const filtersEl = document.getElementById("filters");
const resultsEl = document.getElementById("results");

function renderFilters() {
  if (!filtersEl) return;

  filtersEl.innerHTML = Object.entries(FILTER_OPTIONS)
    .map(([key, values]) => {
      const label = key[0].toUpperCase() + key.slice(1);
      const chips = values
        .map((val) => {
          const active = state[key] === val ? "active" : "";
          return `<button type="button" class="chip ${active}" data-key="${key}" data-val="${val}">${val}</button>`;
        })
        .join("");
      return `<div class="filter-group"><h2>${label}</h2><div class="chips">${chips}</div></div>`;
    })
    .join("");
}

function isFeelingCompatibleWithGenre(song) {
  const feelings = Array.isArray(song?.feeling) ? song.feeling : [];
  const genre = String(song?.genre || "").toLowerCase();

  for (const feeling of feelings) {
    const blocked = DISALLOWED_FEELING_GENRE[feeling] || [];
    if (blocked.some((b) => genre.includes(b.toLowerCase()))) {
      return false;
    }
  }
  return true;
}

function matchesHardFilter(song) {
  if (state.time !== "Any" && !song.time?.includes(state.time)) return false;
  if (state.weather !== "Any" && !song.weather?.includes(state.weather)) return false;
  if (state.feeling !== "Any") {
    if (!song.feeling?.includes(state.feeling)) return false;
    const blocked = DISALLOWED_FEELING_GENRE[state.feeling] || [];
    if (blocked.some((b) => String(song.genre || "").toLowerCase().includes(b.toLowerCase()))) {
      return false;
    }
  }
  if (state.pace !== "Any" && song.pace !== state.pace) return false;
  return true;
}

function scoreSong(song) {
  let score = 0;
  if (state.time !== "Any" && song.time?.includes(state.time)) score += 2;
  if (state.weather !== "Any" && song.weather?.includes(state.weather)) score += 2;
  if (state.feeling !== "Any" && song.feeling?.includes(state.feeling)) score += 3;
  if (state.pace !== "Any" && song.pace === state.pace) score += 3;
  return score + Math.random() * 0.6;
}

function popularityRank(familiarity) {
  const value = String(familiarity || "").toLowerCase();
  if (value === "known") return 2;
  if (value === "niche") return 1;
  return 0;
}

function sortPicks(items) {
  if (state.sortBy === "known") {
    return [...items].sort((a, b) => popularityRank(b.familiarity) - popularityRank(a.familiarity));
  }
  if (state.sortBy === "niche") {
    return [...items].sort((a, b) => popularityRank(a.familiarity) - popularityRank(b.familiarity));
  }
  return items;
}

function spotifyUrl(track) {
  if (track.spotify) return track.spotify;
  const searchTerm = track.query || `${track.artist || ""} ${track.title || ""}`.trim();
  return `https://open.spotify.com/search/${encodeURIComponent(searchTerm)}`;
}

function stepSlide(delta) {
  if (!currentPicks.length) return;
  const total = currentPicks.length;
  currentIndex = (currentIndex + delta + total) % total;
  renderSlide("ok");
}

function renderSlide(mode = "ok") {
  if (!resultsEl) return;
  resultsEl.classList.remove("hidden");

  const sortButtonsHtml = SORT_OPTIONS.map(
    (opt) =>
      `<button type="button" class="seg-btn ${state.sortBy === opt.value ? "active" : ""}" data-sort-val="${opt.value}">${opt.label}</button>`
  ).join("");

  const headerHtml = `
    <div class="results-header">
      <div class="sort-bar">
        <span class="results-title">Sort by</span>
        <div class="segmented" role="group" aria-label="Sort by">
          ${sortButtonsHtml}
        </div>
      </div>
      <button type="button" id="findAgainBtn" class="btn ghost">Find Again</button>
    </div>
  `;

  if (!currentPicks.length) {
    let title = "No exact matches for those filters";
    let desc = "Try setting one filter back to <strong>Any</strong>, or add more tracks for this combo.";

    if (mode === "empty-json") {
      title = loadError ? "Failed to read data/songs.json" : "data/songs.json is still empty";
      desc = loadError
        ? `Error: <code>${loadError}</code> — cek koma/kutip di <code>data/songs.json</code>.`
        : rawSongCount > 0
          ? `Ada ${rawSongCount} lagu di JSON, tapi semuanya kepotong aturan feeling/genre.`
          : "Add your curated songs to <code>data/songs.json</code> first.";
    }

    resultsEl.innerHTML = `
      ${headerHtml}
      <div class="empty-state">
        <strong>${title}</strong>
        <span>${desc}</span>
      </div>
    `;
    bindResultControls();
    return;
  }

  const track = currentPicks[currentIndex];
  const isTopMatch = currentIndex === 0 && state.sortBy === "match";
  const badgeText = isTopMatch
    ? `Top Match · ${track.familiarity || "Curated"}`
    : `Pick #${currentIndex + 1} · ${track.familiarity || "Curated"}`;

  const feelingsDisplay = (Array.isArray(track.feeling) ? track.feeling : []).filter(
    (f) => f !== "Nostalgic"
  );

  const dotsHtml = currentPicks
    .map(
      (_, idx) =>
        `<button type="button" class="dot ${idx === currentIndex ? "active" : ""}" data-idx="${idx}" aria-label="Show track ${idx + 1}"></button>`
    )
    .join("");

  resultsEl.innerHTML = `
    ${headerHtml}
    <div id="carouselStage" class="carousel-stage">
      <article class="song-card">
        <div class="card-top">
          <span class="badge ${isTopMatch ? "top-match" : ""}">${badgeText}</span>
          <span class="counter">${currentIndex + 1} / ${currentPicks.length}</span>
        </div>
        <h2>${track.title || "Untitled"}</h2>
        <div class="artist">${track.artist || "Unknown Artist"}</div>
        <div class="meta">Genre: ${track.genre || "-"} · ${track.pace || "-"} · ${feelingsDisplay.join(", ")}</div>
        <p class="note">${track.note || ""}</p>
        <a class="btn primary" href="${spotifyUrl(track)}" target="_blank" rel="noopener">Listen on Spotify</a>
      </article>
    </div>

    <div class="carousel-controls">
      <button type="button" id="prevBtn" class="nav-btn" aria-label="Previous song">← Prev</button>
      <div class="dots">${dotsHtml}</div>
      <button type="button" id="nextBtn" class="nav-btn" aria-label="Next song">Next →</button>
    </div>
  `;

  bindResultControls();
}

function bindResultControls() {
  if (!resultsEl) return;

  resultsEl.querySelectorAll("[data-sort-val]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.sortBy = btn.dataset.sortVal;
      if (currentPicks.length) {
        currentPicks = sortPicks(currentPicks);
        currentIndex = 0;
      }
      renderSlide(currentPicks.length ? "ok" : "no-match");
    });
  });

  document.getElementById("findAgainBtn")?.addEventListener("click", findSongs);
  document.getElementById("prevBtn")?.addEventListener("click", () => stepSlide(-1));
  document.getElementById("nextBtn")?.addEventListener("click", () => stepSlide(1));

  resultsEl.querySelectorAll(".dot").forEach((dot) => {
    dot.addEventListener("click", () => {
      currentIndex = Number(dot.dataset.idx);
      renderSlide("ok");
    });
  });

  const stage = document.getElementById("carouselStage");
  if (stage) {
    let startX = 0;
    stage.addEventListener("pointerdown", (e) => {
      startX = e.clientX;
    });
    stage.addEventListener("pointerup", (e) => {
      const diff = e.clientX - startX;
      if (Math.abs(diff) < 35) return;
      stepSlide(diff < 0 ? 1 : -1);
    });
  }
}

function findSongs() {
  if (!songs.length) {
    currentPicks = [];
    renderSlide("empty-json");
    return;
  }

  const scored = songs
    .filter(matchesHardFilter)
    .map((song) => ({ song, score: scoreSong(song) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((item) => item.song);

  currentPicks = sortPicks(scored);
  currentIndex = 0;
  renderSlide(currentPicks.length ? "ok" : "no-match");
  resultsEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

filtersEl?.addEventListener("click", (e) => {
  const btn = e.target.closest(".chip");
  if (!btn) return;
  state[btn.dataset.key] = btn.dataset.val;
  renderFilters();
});

document.getElementById("findBtn")?.addEventListener("click", findSongs);

document.getElementById("resetBtn")?.addEventListener("click", () => {
  Object.keys(state).forEach((k) => {
    state[k] = k === "sortBy" ? "match" : "Any";
  });
  currentPicks = [];
  currentIndex = 0;
  if (resultsEl) {
    resultsEl.classList.add("hidden");
    resultsEl.innerHTML = "";
  }
  renderFilters();
});

async function init() {
  resultsEl?.classList.add("hidden");
  renderFilters();
  loadError = "";
  rawSongCount = 0;

  try {
    const res = await fetch(`./data/songs.json?v=${Date.now()}`);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const raw = await res.json();
    if (!Array.isArray(raw)) {
      throw new Error("Root JSON harus berupa array [...]");
    }
    rawSongCount = raw.length;
    songs = raw.filter((s) => isFeelingCompatibleWithGenre(s));
  } catch (err) {
    loadError = err?.message || "Invalid JSON";
    songs = [];
  }
}

init();