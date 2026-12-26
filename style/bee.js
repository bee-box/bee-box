/* Shared by sheet.html and grid.html. Each page sets <body data-tool="…">. */

const RANKS = [["Good Start", .02], ["Moving Up", .05], ["Good", .08], ["Solid", .15], ["Nice", .25],
  ["Great", .4], ["Amazing", .5], ["Genius", .7], ["Queen Bee", 1]];
const SITE = "thecompletelyunauthorizedgamestoolbox.com";
const $ = id => document.getElementById(id);

const state = {
  tool: document.body.dataset.tool,
  puzzle: null,
  fromId: false,          // opened from a newsletter link, which may show today's puzzle on any tool
  flipped: new Set(),     // words the reader tapped
  all: false,             // "Reveal all" is on
  ranks: false,
  lengths: false,         // Bee Sheet: show each word's length in its box
  sort: "letter",         // Bee Sheet: group by "letter" or "length"
  jumble: false,          // Bee Sheet: show scrambled words instead of first two letters
  answers: false          // Bee Sheet: print an extra page with the answers
};
const toolName = () => state.tool === "grid" ? "Bee Grid" : state.jumble ? "Bee Jumble" : "Bee Sheet";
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
      // Today's puzzle is for subscribers, except on Bee Grid
      if (!date) date = state.tool === "grid" ? info.latest : step(info.latest, -1);
      else if (date === info.latest && state.tool !== "grid") {
        openSubscribe();
        date = step(date, -1);
      }
      puzzle = await getPuzzle(date);
    }
    if (!puzzle) return showMissing(date);
    show(puzzle, Boolean(id));
  } catch (err) {
    console.error("Puzzle load error:", err);
    showMessage("The puzzle didn't load. Check your connection and try again.");
  }
}

function show(puzzle, fromId) {
  state.puzzle = puzzle;
  state.fromId = fromId;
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
  state.jumble = pick("jumble", "jumble", "1", "0") === "1";
}
function saveOptions() {
  const options = { lengths: state.lengths ? "1" : "0", sort: state.sort, jumble: state.jumble ? "1" : "0" };
  try { localStorage.setItem("bee-options", JSON.stringify(options)); } catch {}
  const url = new URL(location);
  if (Object.keys(options).some(name => url.searchParams.has(name))) {
    Object.entries(options).forEach(([name, value]) => url.searchParams.set(name, value));
    history.replaceState(null, "", url);
  }
}

/* ───── Moving around ───── */

function linkTo(tool, date = state.puzzle.date) {
  const { puzzle, fromId } = state;
  const query = fromId && date === puzzle.date ? `puzzleid=${puzzle.id}` : `date=${date}`;
  return `${tool}.html?${query}`;
}
function goToDate(date) {
  if (!isDate(date) || date === state.puzzle?.date) return;
  if (date === info.latest && state.tool !== "grid") {
    openSubscribe();
    $("date").value = state.puzzle?.date || "";
    return;
  }
  history.pushState(null, "", `${state.tool}.html?date=${date}`);
  load();
}
function goToTool(tool) {
  if (tool === state.tool) return;
  if (tool !== "grid" && !state.fromId && state.puzzle.date === info.latest) return openSubscribe();
  history.pushState(null, "", linkTo(tool));
  state.tool = tool;
  render();
  window.gtag?.("event", "page_view", { page_title: document.title, page_location: location.href });
}
addEventListener("popstate", () => {
  state.tool = location.pathname.match(/(sheet|grid)(\.html)?$/)?.[1] || state.tool;
  load();
});

/* ───── Puzzle helpers ───── */

const isOpen = word => state.all !== state.flipped.has(word);
const count = n => `${n} ${n === 1 ? "word" : "words"}`;
const points = share => Math.round(state.puzzle.queenbee * share);
const rankList = () => RANKS.map(([name, share]) => `<span>${name} ${points(share)}</span>`).join(", ");
const byLetter = () => [...state.puzzle.letters].map(letter => [letter, state.puzzle.words.filter(w => w[0][0] === letter)]);
const lengthsUsed = () => [...new Set(state.puzzle.words.map(w => w[0].length))].sort((a, b) => a - b);
const byLength = () => lengthsUsed().map(n => [n, state.puzzle.words.filter(w => w[0].length === n)]);
const lengthList = words => words.map(w => w[0].length).sort((a, b) => a - b);
function stats() {
  const { words, pangrams, perfect, bingo } = state.puzzle;
  return `${count(words.length)}, ${pangrams} ${pangrams === 1 ? "pangram" : "pangrams"} (${perfect} perfect), ${bingo ? "bingo" : "no bingo"}`;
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
    a.href = linkTo(a.dataset.go);
    a.dataset.go === tool ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });

  const { words, pangrams, perfect, bingo, queenbee } = puzzle;
  const figure = (n, label) => `<div><b>${n}</b><span>${label}</span></div>`;
  $("puzzle").innerHTML = `
    <section class="summary" aria-label="Puzzle summary">${hive()}
      <div><div class="figures">${figure(words.length, words.length === 1 ? "word" : "words")}${figure(pangrams, pangrams === 1 ? "pangram" : "pangrams")}${tool === "grid" ? figure(perfect, perfect === 1 ? "perfect pangram" : "perfect pangrams") : figure(points(.7), "Genius")}${figure(queenbee, "Queen Bee")}</div>
      ${tool === "grid" ? `<p class="more"><span>${bingo ? "Bingo" : "No bingo"}</span></p><p class="small-ranks">${rankList()}</p>` : `<p class="more"><span>${perfect} perfect, ${bingo ? "bingo" : "no bingo"}</span> <button type="button" class="link" id="ranks" aria-expanded="${state.ranks}">${state.ranks ? "Hide ranks" : "All ranks"}</button></p>`}</div>
    </section>
    ${state.ranks && tool !== "grid" ? `<ul class="ranks">${RANKS.map(([name, share]) => `<li><span>${name}</span><b>${points(share)}</b></li>`).join("")}</ul>` : ""}
    <div class="bar">
      ${tool === "grid" ? "" : `<button type="button" class="button dark" id="reveal">${state.all ? "Hide all" : "Reveal all"}</button>`}
      <button type="button" class="button" id="printButton">Print</button>
      <button type="button" class="button" id="share">Share</button>
      ${tool === "grid" ? "" : `<label class="check"><input type="checkbox" id="answers"${state.answers ? " checked" : ""}> Print answers too</label>
      <span class="found" id="found" role="status"></span>`}
      ${tool === "sheet" ? `<div class="options">
        <fieldset><legend>Sort by</legend>
          <label><input type="radio" name="sort" value="letter"${state.sort === "letter" ? " checked" : ""}><span>First letter</span></label>
          <label><input type="radio" name="sort" value="length"${state.sort === "length" ? " checked" : ""}><span>Length</span></label>
        </fieldset>
        <label class="check"><input type="checkbox" id="jumble"${state.jumble ? " checked" : ""}> Jumble the words</label>
        ${state.sort === "letter" ? `<label class="check"><input type="checkbox" id="lengths"${state.lengths ? " checked" : ""}> Show each word's length</label>` : ""}
      </div>` : ""}
    </div>
    ${tool === "grid" ? gridView() : sheetView()}`;
  refreshWords();
}

const wordButton = corner => ([word, jumble]) =>
  `<button type="button" class="word" data-word="${word}" data-clue="${state.jumble ? jumble : word.slice(0, 2)}"><span></span>${corner ? `<small aria-label="${word.length} letters">${word.length}</small>` : ""}</button>`;

function lengthGroups() {
  return `<div class="groups">${byLength().map(([n, words]) => `<section><div class="group-head"><h2>${n} letters</h2><span>${count(words.length)}</span></div>
    <div class="words">${words.map(wordButton(false)).join("")}</div></section>`).join("")}</div>`;
}
function sheetView() {
  if (state.sort === "length") return lengthGroups();
  return `<div class="letters">${byLetter().filter(([, words]) => words.length).map(([letter, words]) => `<section>
    <div class="letter-head"><h2${letter === state.puzzle.center ? ' class="center"' : ""}>${letter}</h2><span>${count(words.length)}</span></div>
    ${state.lengths ? "" : `<div class="lengths" aria-label="Word lengths">${lengthList(words).map(n => `<span data-letter="${letter}" data-length="${n}">${n}</span>`).join("")}</div>`}
    <div class="words">${words.map(wordButton(state.lengths)).join("")}</div></section>`).join("")}</div>`;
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
    b.classList.toggle("open", open);
    b.classList.toggle("long", b.firstElementChild.textContent.length > 8);
    b.classList.toggle("longest", b.firstElementChild.textContent.length > 10);
    b.setAttribute("aria-pressed", open);
  });
  // Fill in the length circles of revealed words
  const found = state.puzzle.words.filter(w => isOpen(w[0]));
  document.querySelectorAll(".lengths span").forEach(s => s.classList.remove("open"));
  found.forEach(([w]) => document.querySelector(`.lengths span[data-letter="${w[0]}"][data-length="${w.length}"]:not(.open)`)?.classList.add("open"));
  if ($("found")) $("found").textContent = `${found.length} of ${state.puzzle.words.length} revealed`;
  if ($("reveal")) $("reveal").textContent = state.all ? "Hide all" : "Reveal all";
  renderPrint();
}

/* ───── Print: one letter-size page per worksheet, sized to fit ───── */

const PAGE = 762; // px left on the page for the worksheet, under the header

function qr(page) {
  const rows = state.puzzle.qr[page], size = rows.length;
  let path = "";
  rows.forEach((hex, y) => [...BigInt(`0x${hex}`).toString(2).padStart(size, "0")].forEach((bit, x) => { if (bit === "1") path += `M${x} ${y}h1v1h-1z`; }));
  return `<svg class="qr" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="Code that opens this puzzle online"><path d="${path}"></path></svg>`;
}
function printPage(title, body, page) {
  return `<section class="page"><header>${hive()}<div><h1>${title}</h1><p class="day">${niceDate(state.puzzle.date)}</p><p>${stats()}</p>
    <p class="small-ranks">${rankList()}</p></div><div class="scan">${qr(page)}${page === "grid" ? "Scan to open this grid" : "Scan for answers"}</div></header>
    ${body}<p class="end">THE END</p>
    <footer><span>${SITE}</span><span>Made by Kevin Kolb. Not affiliated with The New York Times.</span></footer></section>`;
}

/* One column per letter. A letter with very many words gets a wider column with boxes side by side. */
function printColumns(kind) {
  const WIDTH = 720, GAP = 6, EMPTY = 34, HEAD = 34;
  const groups = byLetter(), filled = groups.filter(([, words]) => words.length);
  const circles = kind === "circles", tallest = { circles: 44, lengths: 50, answers: 26 }[kind];
  const span = Object.fromEntries(filled.map(([letter]) => [letter, 1]));
  let units, unit, circlesHeight, rowHeight;
  for (;;) {
    units = Object.values(span).reduce((a, b) => a + b);
    unit = (WIDTH - GAP * (groups.length - 1) - EMPTY * (groups.length - filled.length)) / units;
    circlesHeight = circles ? Math.max(...filled.map(([letter, words]) => Math.ceil(words.length / Math.floor((unit * span[letter] - 6) / 22)) * 22 + 8)) : 0;
    rowHeight = (PAGE - HEAD - circlesHeight - 12) / Math.max(...filled.map(([letter, words]) => Math.ceil(words.length / span[letter])));
    if (rowHeight >= 25 || units >= 9) break;
    span[filled.reduce((a, b) => b[1].length / span[b[0]] > a[1].length / span[a[0]] ? b : a)[0]]++;
  }
  rowHeight = Math.min(tallest, Math.floor(rowHeight));
  const cell = ([word, , pangram]) => kind === "answers"
    ? `<div class="answer${pangram ? " pangram" : ""}${word.length > 9 ? " long" : ""}">${word}</div>`
    : `<div class="box${isOpen(word) ? " open" : ""}${isOpen(word) && word.length > 9 ? " long" : ""}"><span>${isOpen(word) ? word : word.slice(0, 2)}</span>${kind === "lengths" ? `<small>${word.length}</small>` : ""}</div>`;
  return `<div class="columns" style="--row:${rowHeight}px">${groups.map(([letter, words]) => {
    const n = span[letter] || 0;
    return `<div style="width:${((n ? unit * n : EMPTY) / WIDTH * 100).toFixed(3)}%"><div class="head${letter === state.puzzle.center ? " center" : ""}"><b>${letter}</b> ${words.length}</div>
      ${circles ? `<div class="circles" style="height:${circlesHeight}px">${lengthList(words).map(k => `<span>${k}</span>`).join("")}</div>` : ""}
      ${n ? `<div class="cells" style="grid-template-rows:repeat(${Math.ceil(words.length / n)},${rowHeight}px);grid-template-columns:repeat(${n},minmax(0,1fr))">${words.map(cell).join("")}</div>` : ""}</div>`;
  }).join("")}</div>`;
}

/* Boxes in rows, grouped by word length. The largest jumbles run to a second page. */
function printBands(smallest, tallest) {
  const groups = state.sort === "length" ? byLength() : byLetter().filter(([, words]) => words.length);
  const heading = (key, n) => state.sort === "length" ? `${key}-letter words (${n})` : `${key} (${count(n)})`;
  const clue = ([word, jumble]) => isOpen(word) ? word : state.jumble ? jumble : word.slice(0, 2);
  let across, height;
  for (across of [4, 5]) {
    height = (PAGE - groups.length * 34) / groups.reduce((sum, [, words]) => sum + Math.ceil(words.length / across), 0);
    if (height >= smallest) break;
  }
  height = Math.max(smallest, Math.min(tallest, Math.floor(height)));
  return groups.map(([key, words]) => `<div class="band"><h2>${heading(key, words.length)}</h2>
    <div style="grid-template-columns:repeat(${across},minmax(0,1fr));grid-auto-rows:${height}px">${words.map(w =>
      `<div class="box${isOpen(w[0]) ? " open" : ""}"><span>${clue(w)}</span>${state.sort === "letter" && state.lengths ? `<small>${w[0].length}</small>` : ""}</div>`).join("")}</div></div>`).join("");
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
    : printColumns(state.lengths ? "lengths" : "circles");
  $("print").innerHTML = printPage(toolName(), body, tool === "sheet" && state.jumble ? "jumble" : tool) +
    (state.answers && tool !== "grid" ? printPage("Answers", printColumns("answers") + `<p class="note">Pangrams are bold and underlined.</p>`, "sheet") : "");
}

/* ───── Subscribe and share ───── */

function openSubscribe() {
  const frame = $("subscribe").querySelector("iframe");
  if (!frame.src) frame.src = frame.dataset.src; // load the form only when it is needed
  $("subscribe").showModal();
}
async function share() {
  // Share by date, so today's subscriber link isn't passed around
  const { puzzle, tool } = state;
  const today = puzzle.date === info.latest && tool !== "grid";
  const link = new URL(`${tool}.html`, location.href);
  if (!today) link.searchParams.set("date", puzzle.date);
  if (tool === "sheet" && state.jumble) link.searchParams.set("jumble", "1");
  const url = link.href;
  const data = { title: toolName(), text: today ? `${toolName()}: free hints and printable worksheets for the Spelling Bee` : `${toolName()} for ${niceDate(puzzle.date)}`, url };
  if (navigator.share) {
    try { await navigator.share(data); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    $("share").textContent = "Link copied";
  } catch {
    prompt("Copy this link:", url);
  }
  setTimeout(() => { if ($("share")) $("share").textContent = "Share"; }, 2000);
}

/* ───── Events ───── */

document.addEventListener("click", e => {
  const word = e.target.closest(".word"), tab = e.target.closest("[data-go]"), button = e.target.closest("button");
  if (word) {
    const w = word.dataset.word;
    state.flipped.has(w) ? state.flipped.delete(w) : state.flipped.add(w);
    refreshWords();
  } else if (tab && state.puzzle && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    goToTool(tab.dataset.go);
  } else if (e.target.closest("[data-subscribe]")) {
    e.preventDefault();
    openSubscribe();
  } else if (e.target.id === "subscribe") {
    $("subscribe").close(); // clicked outside the form
  } else if (button) {
    if (button.id === "reveal") { state.all = !state.all; state.flipped.clear(); refreshWords(); }
    if (button.id === "ranks") { state.ranks = !state.ranks; render(); $("ranks").focus(); }
    if (button.id === "printButton") print();
    if (button.id === "share") share();
    if (button.id === "previous") goToDate(step(state.puzzle.date, -1));
    if (button.id === "next") goToDate(step(state.puzzle.date, 1));
  }
});
document.addEventListener("change", e => {
  if (e.target.id === "date") goToDate(e.target.value);
  if (e.target.id === "answers") { state.answers = e.target.checked; renderPrint(); }
  if (e.target.id === "lengths") { state.lengths = e.target.checked; saveOptions(); render(); $("lengths").focus(); }
  if (e.target.id === "jumble") { state.jumble = e.target.checked; saveOptions(); render(); $("jumble").focus(); }
  if (e.target.name === "sort") { state.sort = e.target.value; saveOptions(); render(); document.querySelector("[name=sort]:checked").focus(); }
});

readOptions(new URLSearchParams(location.search));
load();
