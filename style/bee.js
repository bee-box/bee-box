/* The tools: sheet.html and grid.html. Each page sets <body data-tool="…">. Loads after site.js. */

const RANKS = [["Good Start", .02], ["Moving Up", .05], ["Good", .08], ["Solid", .15], ["Nice", .25],
  ["Great", .4], ["Amazing", .5], ["Genius", .7], ["Queen Bee", 1]];
const SITE = "thecompletelyunauthorizedgamestoolbox.com";
const $ = id => document.getElementById(id);

const state = {
  tool: document.body.dataset.tool,
  puzzle: null,
  flipped: new Set(),     // words the reader tapped
  all: false,             // "Show words" is on
  lengths: false,         // Bee Sheet: show each word's length in its box
  sort: "letter",         // Bee Sheet: group by "letter", or by "length" while lengths show
  letters: 2,             // Bee Sheet: how many first letters each box shows, 2 or 1
  jumble: false           // Bee Sheet: show scrambled words instead of first letters
};
const toolName = () => state.tool === "grid" ? "Bee Grid" : "Bee Sheet";
let info;                 // newest and first puzzle dates, and dates with no puzzle

/* ───── Data ───── */

async function getJSON(path) {
  const res = await fetch(path, { cache: "no-cache" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
const getPuzzle = date => isDate(date) ? getJSON(`data/${date}.json`) : null;

function step(date, days) {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
  return info.missing.includes(next) ? step(next, days) : next;
}
function niceDate(date) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
}

async function load() {
  const params = new URLSearchParams(location.search);
  const id = params.get("puzzleid");
  let date = params.get("date");
  try {
    info ||= await getJSON("data/latest.json");
    let puzzle = null;
    if (id) {
      const m = id.match(/^(\d{4})(\d{2})(\d{2})-/);
      date = m ? m.slice(1).join("-") : (await getJSON("data/ids.json"))[id];
      puzzle = await getPuzzle(date);
      if (puzzle && puzzle.id !== id) puzzle = date = null;
    } else {
      date ||= info.latest;
      puzzle = await getPuzzle(date);
    }
    if (!puzzle) return showMissing(date);
    show(puzzle);
  } catch (err) {
    console.error("Puzzle load error:", err);
    showMessage("The puzzle didn't load. Check your connection and try again.");
  }
}

function show(puzzle) {
  state.puzzle = puzzle;
  state.flipped.clear();
  state.all = false;
  render();
}

function showMissing(date) {
  const ahead = isDate(date) && date > info.latest;
  showMessage(ahead
    ? `The ${toolName()} for ${niceDate(date)} isn't ready yet. It appears early that morning, so please check back then.`
    : isDate(date) ? `There's no puzzle for ${niceDate(date)}.` : "We couldn't find that puzzle. The link may be incomplete.");
  if (ahead) $("when").textContent = niceDate(date);
}

function showMessage(text) {
  state.puzzle = null;
  $("title").textContent = toolName();
  document.body.classList.add("no-puzzle");
  $("puzzle").innerHTML = `<div class="message"><p></p><a class="button" href="${state.tool}.html">See a recent puzzle</a></div>`;
  $("puzzle").querySelector("p").textContent = text;
  $("print").innerHTML = "";
}

/* ───── Choices that are remembered and carried into print ───── */

function readOptions(params) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("bee-options")) || {}; } catch {}
  const pick = (key, name, on, off) => params.has(name) ? (params.get(name) === on ? on : off) : (saved[key] ?? off);
  state.lengths = pick("lengths", "lengths", "1", "0") === "1";
  state.sort = pick("sort", "sort", "length", "letter");
  if (state.sort === "length") state.lengths = true; // older links sort by length without asking for lengths
  state.letters = Number(pick("letters", "letters", "1", "2"));
  state.jumble = params.get("jumble") === "1"; // not remembered, so the next visit starts with first letters
}
function showWordsAs(value) { // "2" or "1" first letters, "jumble" or "words"
  state.all = value === "words";
  state.jumble = value === "jumble";
  if (value === "1" || value === "2") state.letters = Number(value);
  state.flipped.clear();
  saveOptions();
}
function saveOptions() {
  const options = { lengths: state.lengths ? "1" : "0", sort: state.sort, letters: String(state.letters) };
  try { localStorage.setItem("bee-options", JSON.stringify(options)); } catch {}
  options.jumble = state.jumble ? "1" : "0";
  const url = new URL(location);
  if (Object.keys(options).some(name => url.searchParams.has(name))) {
    Object.entries(options).forEach(([name, value]) => url.searchParams.set(name, value));
    history.replaceState(null, "", url);
  }
}

/* ───── Moving around ───── */

const linkTo = (tool, date = state.puzzle.date) => `${tool}.html?date=${date}${tool === "sheet" && state.jumble ? "&jumble=1" : ""}`;
function goToDate(date) {
  if (!isDate(date) || date === state.puzzle?.date) return;
  history.pushState(null, "", linkTo(state.tool, date));
  load();
}
function goToTool(tool) {
  if (tool === state.tool) return;
  history.pushState(null, "", linkTo(tool));
  state.tool = tool;
  render();
  window.gtag?.("event", "page_view", { page_title: document.title, page_location: location.href });
}
addEventListener("popstate", () => {
  state.tool = location.pathname.match(/(sheet|grid)(\.html)?$/)?.[1] || state.tool;
  readOptions(new URLSearchParams(location.search));
  load();
});

/* ───── Puzzle helpers ───── */

const clueFor = ([word, jumble]) => state.jumble ? jumble : word.slice(0, state.letters);
const isOpen = word => state.all !== state.flipped.has(word);
const pangramLabel = word => !isOpen(word) || new Set(word).size < 7 ? "" : word.length === 7 ? "PERFECT PANGRAM" : "PANGRAM"; // only once revealed
const printedLabel = word => pangramLabel(word) && `<em>${pangramLabel(word)}</em>`;
const count = n => `${n} ${n === 1 ? "word" : "words"}`;
const points = share => Math.round(state.puzzle.queenbee * share);
const rankList = () => RANKS.map(([name, share]) => `<span>${name} ${points(share)}</span>`).join(", ");
const byLetter = () => [...state.puzzle.letters].map(letter => [letter, state.puzzle.words.filter(w => w[0][0] === letter)]);
const lengthsUsed = () => [...new Set(state.puzzle.words.map(w => w[0].length))].sort((a, b) => a - b);
const byLength = () => lengthsUsed().map(n => [n, state.puzzle.words.filter(w => w[0].length === n)]);
function stats() {
  const { words, pangrams, perfect, bingo } = state.puzzle;
  return `${words.length} ${words.length === 1 ? "Word" : "Words"}, ${pangrams} ${pangrams === 1 ? "Pangram" : "Pangrams"} (${perfect} Perfect), ${bingo ? "Bingo" : "No Bingo"}`;
}
function twoLetterStarts() {
  const starts = {};
  state.puzzle.words.forEach(([w]) => { starts[w.slice(0, 2)] = (starts[w.slice(0, 2)] || 0) + 1; });
  return byLetter().filter(([, words]) => words.length)
    .map(([letter]) => Object.entries(starts).filter(([two]) => two[0] === letter));
}
function hive() {
  const { center, letters } = state.puzzle;
  const spots = [[0, 0], [0, -70], [60, -35], [60, 35], [0, 70], [-60, 35], [-60, -35]];
  const all = [center, ...[...letters].filter(l => l !== center)];
  return `<svg class="hive" role="img" aria-label="Center letter ${center}, with ${all.slice(1).join(", ")} around it" viewBox="-103 -112 206 224">` +
    all.map((letter, i) => {
      const [x, y] = spots[i];
      const corners = [0, 1, 2, 3, 4, 5].map(k => `${(x + 38 * Math.cos(Math.PI / 3 * k)).toFixed(1)},${(y + 38 * Math.sin(Math.PI / 3 * k)).toFixed(1)}`);
      return `<polygon points="${corners.join(" ")}"${i ? "" : ' class="center"'}></polygon><text x="${x}" y="${y + 10}">${letter}</text>`;
    }).join("") + "</svg>";
}

/* ───── Screen ───── */

function render() {
  const { tool, puzzle } = state;
  if (!puzzle) return;
  document.body.dataset.tool = tool;
  document.body.classList.remove("no-puzzle");
  document.title = `${toolName()}, ${niceDate(puzzle.date)}`;
  $("title").textContent = toolName();
  $("when").textContent = niceDate(puzzle.date);
  $("date").value = puzzle.date;
  $("date").min = info.first;
  $("date").max = info.latest;
  $("previous").disabled = puzzle.date <= info.first;
  $("next").disabled = puzzle.date >= info.latest;
  document.querySelectorAll("[data-go]").forEach(a => {
    a.dataset.go === tool ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });

  keepDay(puzzle.date === info.latest ? "" : puzzle.date);

  const { words, pangrams, perfect, bingo } = puzzle;
  const figure = (n, label) => `<div><b>${n}</b><span>${label}</span></div>`;
  $("puzzle").innerHTML = `
    <section class="summary" aria-label="Puzzle summary">${hive()}
      <div class="actions"><button type="button" class="button" id="printButton">PRINT TO PLAY</button><button type="button" class="button" id="share">SHARE</button></div>
      <div class="figures">${figure(words.length, words.length === 1 ? "Word" : "Words")}${figure(`${pangrams}/${perfect}`, `${pangrams > 1 ? "Pangrams" : "Pangram"}/Perfect`)}${figure(bingo ? 1 : 0, "Bingo")}</div>
      <ol class="ranks" aria-label="Ranks">${RANKS.map(([name, share]) => `<li><span>${name}</span> <b>${points(share)}</b></li>`).join("")}</ol>
    </section>
    ${tool === "grid" ? "" : controls()}
    ${tool === "grid" ? gridView() : sheetView()}`;
  refreshWords();
}

function controls() { // each choice carries a sample of what the boxes will show
  const shown = state.all ? "words" : state.jumble ? "jumble" : String(state.letters);
  const choice = (type, attrs, on, sample, label) => `<label><input type="${type}" ${attrs}${on ? " checked" : ""}><span><i aria-hidden="true">${sample}</i>${label}</span></label>`;
  const show = [["1", "H", "First letter"], ["2", "HO", "First two"], ["jumble", "YNEHO", "Jumbled"], ["words", "HONEY", "Whole word"]];
  return `<section class="build" aria-labelledby="buildTitle">
      <div><h2 id="buildTitle">Build your sheet</h2><p>Pick what each box shows. It prints the same.</p></div>
      <div class="show" role="radiogroup" aria-label="Each box shows">${show.map(([value, sample, label]) => choice("radio", `name="show" value="${value}"`, value === shown, sample, label)).join("")}</div>
      <b class="plus" aria-hidden="true">+</b>
      <div class="lengths">${choice("checkbox", 'id="lengths"', state.lengths, "HO<sup>5</sup>", "Word lengths")}${state.lengths ? choice("checkbox", 'id="sort"', state.sort === "length", "4 5 6", "Sort by length") : ""}</div>
    </section>`;
}

const wordButton = ([word, jumble]) =>
  `<button type="button" class="word" data-word="${word}" data-clue="${clueFor([word, jumble])}"><span></span>${state.lengths ? `<small aria-label="${word.length} letters">${word.length}</small>` : ""}<em></em></button>`;

function lengthGroups() {
  return `<div class="groups">${byLength().map(([n, words]) => `<section><div class="group-head"><h2>${n} letters</h2><span>${count(words.length)}</span></div>
    <div class="words">${words.map(wordButton).join("")}</div></section>`).join("")}</div>`;
}
function sheetView() {
  if (state.sort === "length") return lengthGroups();
  return `<div class="letters">${byLetter().filter(([, words]) => words.length).map(([letter, words]) => `<section>
    <div class="letter-head"><h2${letter === state.puzzle.center ? ' class="center"' : ""}>${letter}</h2><span>${count(words.length)}</span></div>
    <div class="words">${words.map(wordButton).join("")}</div></section>`).join("")}</div>`;
}
function gridTable() {
  const lengths = lengthsUsed(), { words, center } = state.puzzle;
  const row = (head, list, cls) => `<tr${cls}><th scope="row">${head}</th>${lengths.map(n => `<td>${list.filter(w => w[0].length === n).length || "-"}</td>`).join("")}<td><b>${list.length}</b></td></tr>`;
  return `<table class="grid"><thead><tr><td></td>${lengths.map(n => `<th scope="col">${n}</th>`).join("")}<th scope="col">Σ</th></tr></thead>
    <tbody>${byLetter().filter(([, list]) => list.length).map(([letter, list]) => row(letter, list, letter === center ? ' class="center"' : "")).join("")}</tbody>
    <tfoot>${row("Σ", words, "")}</tfoot></table>`;
}
function gridView() {
  return `<div class="grid-view"><section><h2>Words by letter and length</h2><div class="scroll">${gridTable()}</div></section>
    <section><h2>Two letter list</h2>${twoLetterStarts().map(list => `<p class="starts">${list.map(([two, n]) => `<span><b>${two}</b> ${n}</span>`).join("")}</p>`).join("")}</section></div>`;
}

function refreshWords() {
  document.querySelectorAll(".word").forEach(b => {
    const open = isOpen(b.dataset.word);
    b.firstElementChild.textContent = open ? b.dataset.word : b.dataset.clue;
    b.lastElementChild.textContent = pangramLabel(b.dataset.word);
    b.classList.toggle("open", open);
    b.classList.toggle("long", b.firstElementChild.textContent.length > 8);
    b.classList.toggle("longest", b.firstElementChild.textContent.length > 10);
    b.classList.toggle("giant", b.firstElementChild.textContent.length > 12);
    b.setAttribute("aria-pressed", open);
  });
  renderPrint();
}

/* ───── Print: one letter-size page per worksheet, sized to fit ───── */

const PAGE = 740; // px left on the page for the worksheet, under the header

function qr(page) {
  const rows = state.puzzle.qr[page], size = rows.length;
  let path = "";
  rows.forEach((hex, y) => [...BigInt(`0x${hex}`).toString(2).padStart(size, "0")].forEach((bit, x) => { if (bit === "1") path += `M${x} ${y}h1v1h-1z`; }));
  return `<svg class="qr" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="Code that opens this puzzle online"><path d="${path}"></path></svg>`;
}
function printPage(title, body, page) {
  return `<section class="page"><header>${hive()}<div><h1>${title}</h1><p class="day">${niceDate(state.puzzle.date)}</p><p>${stats()}</p></div><div class="scan">${qr(page)}${page === "grid" ? "Scan to open this grid" : "Scan for answers"}</div><p class="small-ranks">${rankList()}</p></header>
    ${body}<p class="end">THE END</p>
    <footer><span>${SITE}</span><span>Made by Kevin Kolb. Not affiliated with The New York Times.</span></footer></section>`;
}

/* One column per letter. A letter with very many words gets a wider column with boxes side by side. */
function printColumns() {
  const WIDTH = 720, GAP = 6, EMPTY = 34, HEAD = 34;
  const groups = byLetter(), filled = groups.filter(([, words]) => words.length);
  const span = Object.fromEntries(filled.map(([letter]) => [letter, 1]));
  let units, unit, rowHeight;
  for (;;) {
    units = Object.values(span).reduce((a, b) => a + b);
    unit = (WIDTH - GAP * (groups.length - 1) - EMPTY * (groups.length - filled.length)) / units;
    rowHeight = (PAGE - HEAD - 12) / Math.max(...filled.map(([letter, words]) => Math.ceil(words.length / span[letter])));
    if (rowHeight >= 25 || units >= 9) break;
    span[filled.reduce((a, b) => b[1].length / span[b[0]] > a[1].length / span[a[0]] ? b : a)[0]]++;
  }
  rowHeight = Math.min(50, Math.floor(rowHeight));
  const cell = ([word]) => `<div class="box${isOpen(word) ? " open" : ""}${isOpen(word) && word.length > 9 ? " long" : ""}"><span>${isOpen(word) ? word : clueFor([word])}</span>${state.lengths ? `<small>${word.length}</small>` : ""}${printedLabel(word)}</div>`;
  return `<div class="columns" style="--row:${rowHeight}px">${groups.map(([letter, words]) => {
    const n = span[letter] || 0;
    return `<div style="width:${((n ? unit * n : EMPTY) / WIDTH * 100).toFixed(3)}%"><div class="head${letter === state.puzzle.center ? " center" : ""}"><b>${letter}</b> ${words.length}</div>
      ${n ? `<div class="cells" style="grid-template-rows:repeat(${Math.ceil(words.length / n)},${rowHeight}px);grid-template-columns:repeat(${n},minmax(0,1fr))">${words.map(cell).join("")}</div>` : ""}</div>`;
  }).join("")}</div>`;
}

/* Boxes in rows, grouped by word length. The largest jumbles run to a second page. */
function printBands(smallest, tallest) {
  const groups = state.sort === "length" ? byLength() : byLetter().filter(([, words]) => words.length);
  const heading = (key, n) => state.sort === "length" ? `${key}-letter words (${n})` : `${key} (${count(n)})`;
  let across, height;
  for (across of [4, 5]) {
    height = (PAGE - groups.length * 34) / groups.reduce((sum, [, words]) => sum + Math.ceil(words.length / across), 0);
    if (height >= smallest) break;
  }
  height = Math.max(smallest, Math.min(tallest, Math.floor(height)));
  return groups.map(([key, words]) => `<div class="band"><h2>${heading(key, words.length)}</h2>
    <div style="grid-template-columns:repeat(${across},minmax(0,1fr));grid-auto-rows:${height}px">${words.map(w =>
      `<div class="box${isOpen(w[0]) ? " open" : ""}"><span>${isOpen(w[0]) ? w[0] : clueFor(w)}</span>${state.lengths ? `<small>${w[0].length}</small>` : ""}${printedLabel(w[0])}</div>`).join("")}</div></div>`).join("");
}
function printGrid() {
  const starts = twoLetterStarts();
  const lines = Math.max(0, Math.floor((PAGE - 38 * (starts.length + 2) - 26 * starts.length - 90) / 30));
  return `${gridTable()}<h2>Two letter list</h2>${starts.map(list => `<p class="starts">${list.map(([two, n]) => `<span>${two}-${n}</span>`).join("")}</p>`).join("")}
    ${lines > 1 ? `<h2>My words</h2><div class="lines">${"<i></i>".repeat(lines * 4)}</div>` : ""}`;
}
function renderPrint() {
  const { tool } = state;
  const body = tool === "grid" ? printGrid()
    : state.jumble ? `<div class="jumbles">${printBands(34, 58)}</div>`
    : state.sort === "length" ? printBands(27, 48)
    : printColumns();
  $("print").innerHTML = printPage(toolName(), body, tool === "sheet" && state.jumble ? "jumble" : tool);
}

/* ───── Share ───── */

async function share() {
  const { puzzle, tool } = state;
  const link = new URL(`${tool}.html`, location.href);
  link.searchParams.set("date", puzzle.date);
  if (tool === "sheet" && state.letters === 1) link.searchParams.set("letters", "1");
  if (tool === "sheet" && state.jumble) link.searchParams.set("jumble", "1");
  const url = link.href;
  const data = { title: toolName(), text: `${toolName()} for ${niceDate(puzzle.date)}`, url };
  if (navigator.share) {
    try { await navigator.share(data); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    $("share").textContent = "LINK COPIED";
  } catch {
    prompt("Copy this link:", url);
  }
  setTimeout(() => { if ($("share")) $("share").textContent = "SHARE"; }, 2000);
}

/* ───── Events ───── */

document.addEventListener("click", e => {
  const word = e.target.closest(".word"), tab = e.target.closest("[data-go]"), button = e.target.closest("button");
  if (word) {
    const w = word.dataset.word;
    state.flipped.has(w) ? state.flipped.delete(w) : state.flipped.add(w);
    refreshWords();
  } else if (tab && tab.dataset.go !== "newsletter" && state.puzzle && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    goToTool(tab.dataset.go);
  } else if (button) {
    if (button.id === "printButton") print();
    if (button.id === "share") share();
    if (button.id === "previous") goToDate(step(state.puzzle.date, -1));
    if (button.id === "next") goToDate(step(state.puzzle.date, 1));
  }
});
document.addEventListener("change", e => {
  if (e.target.id === "date") goToDate(e.target.value);
  if (e.target.id === "lengths") {
    state.lengths = e.target.checked;
    if (!state.lengths) state.sort = "letter"; // sorting by length is only offered while lengths show
    saveOptions(); render(); $("lengths").focus();
  }
  if (e.target.name === "show") {
    showWordsAs(e.target.value);
    render(); document.querySelector("[name=show]:checked").focus();
  }
  if (e.target.id === "sort") { state.sort = e.target.checked ? "length" : "letter"; saveOptions(); render(); $("sort").focus(); }
});

readOptions(new URLSearchParams(location.search));
load();
