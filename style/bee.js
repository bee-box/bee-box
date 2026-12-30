/* The tools: sheet.html, grid.html and build.html, where you choose a Bee Sheet's options before opening it. Each page sets <body data-tool="…">. Loads after site.js. */

const RANKS = [["Good Start", .02], ["Moving Up", .05], ["Good", .08], ["Solid", .15], ["Nice", .25],
  ["Great", .4], ["Amazing", .5], ["Genius", .7], ["Queen Bee", 1]];
const SITE = "thecompletelyunauthorizedgamestoolbox.com";
const $ = id => document.getElementById(id);

const state = {
  tool: document.body.dataset.tool,
  puzzle: null,
  flipped: new Set(),     // words the reader tapped
  before: new Set(),      // the words tapped before Reveal All, for when it's turned off
  all: false,             // Reveal All is on, whatever else is chosen
  lengths: false,         // Bee Sheet: show each word's length in its box
  sort: "letter",         // Bee Sheet: group by "letter", or by "length"
  letters: 2,             // Bee Sheet, the hint mode: how many first letters each box shows, 2 or 1
  jumble: false           // Bee Sheet: add the rest of the word, scrambled, after those first letters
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
  state.flipped = new Set();
  state.before = new Set();
  state.all = new URLSearchParams(location.search).get("all") === "1";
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
  $("puzzle").innerHTML = `<div class="message"><p></p><a class="button" href="${state.tool}.html">See A Recent Puzzle</a></div>`;
  $("puzzle").querySelector("p").textContent = text;
  $("print").innerHTML = "";
}

const SORT_BUTTONS = false; // hidden for now: true brings back Sort By Letter and Sort By Lengths, on the page and in links

/* ───── Choices: carried into print and between days, never remembered. Every visit starts with First Two and nothing added, unless the link asks for something else. ───── */

function readOptions(params) {
  state.sort = SORT_BUTTONS && params.get("sort") === "length" ? "length" : "letter";
  state.lengths = params.get("lengths") === "1";
  state.letters = params.get("letters") === "1" ? 1 : 2;
  state.jumble = params.get("jumble") === "1";
}
function saveOptions() { // keeps a link that carries choices in step with the page
  const options = { lengths: state.lengths ? "1" : "0", sort: state.sort, letters: String(state.letters), jumble: state.jumble ? "1" : "0" };
  const url = new URL(location), building = state.tool === "build"; // Build always carries them, so Back returns to the same choices
  if (building || Object.keys(options).some(name => url.searchParams.has(name))) Object.entries(options).forEach(([name, value]) => url.searchParams.set(name, value));
  if (building && state.all) url.searchParams.set("all", "1");
  if (!state.all) url.searchParams.delete("all");
  if (url.href !== location.href) history.replaceState(null, "", url);
}

/* ───── Moving around ───── */

const linkTo = (tool, date = state.puzzle.date) => `${tool}.html?date=${date}${tool === "sheet" && state.jumble ? `&jumble=1${state.letters === 1 ? "&letters=1" : ""}` : ""}${tool === "sheet" && state.lengths ? "&lengths=1" : ""}`;
function linkWithChoices(tool) { // the full address of this day's page, with every choice that isn't the usual one
  const link = new URL(`${tool}.html`, location.href);
  link.searchParams.set("date", state.puzzle.date);
  if (tool === "sheet" && state.letters === 1) link.searchParams.set("letters", "1");
  if (tool === "sheet" && state.jumble) link.searchParams.set("jumble", "1");
  if (tool === "sheet" && state.lengths) link.searchParams.set("lengths", "1");
  if (tool === "sheet" && state.sort === "length") link.searchParams.set("sort", "length");
  return link;
}
function goToDate(date) {
  if (!isDate(date) || date === state.puzzle?.date) return;
  history.pushState(null, "", linkTo(state.tool, date));
  if (state.tool === "build") saveOptions();
  load();
}
addEventListener("popstate", () => {
  saveOptions(); // choices stay as they are when going back a day
  load();
});

/* ───── Puzzle helpers ───── */

// A jumble keeps the word's real first letters in front, one or two as the hint mode says, and scrambles the rest.
// When that leaves only the word itself (BA LL), it keeps one letter (B LAL). code/waxer.py checks every form.
function jumbleFor(word, jumble) {
  const rest = kept => [...word.slice(0, kept)].reduce((left, letter) => left.replace(letter, ""), jumble);
  const kept = rest(state.letters) === word.slice(state.letters) ? 1 : state.letters;
  return `<b class="first">${word.slice(0, kept)}</b>${rest(kept)}`;
}
const clueFor = ([word, jumble]) => state.jumble ? jumbleFor(word, jumble) : word.slice(0, state.letters);
const isOpen = word => state.all !== state.flipped.has(word);
const pangramLabel = word => !isOpen(word) || new Set(word).size < 7 ? "" : word.length === 7 ? "PERFECT PANGRAM" : "PANGRAM"; // only once revealed
const printedLabel = word => pangramLabel(word) && `<em>${pangramLabel(word)}</em>`;
const count = n => `${n} ${n === 1 ? "Word" : "Words"}`;
const points = share => Math.round(state.puzzle.queenbee * share);
const byLetter = () => [...state.puzzle.letters].map(letter => [letter, state.puzzle.words.filter(w => w[0][0] === letter)]);
const lengthsUsed = () => [...new Set(state.puzzle.words.map(w => w[0].length))].sort((a, b) => a - b);
const byLength = () => lengthsUsed().map(n => [n, state.puzzle.words.filter(w => w[0].length === n)]);
const sortedGroups = () => state.sort === "length" ? byLength() : byLetter().filter(([, words]) => words.length);
function figures() { // the counts in boxes and the ranks along a line, the same on the page and on paper
  const { words, pangrams, perfect, bingo } = state.puzzle;
  const figure = (n, label) => `<div><b>${n}</b><span>${label}</span></div>`;
  return `<div class="figures">${figure(words.length, words.length === 1 ? "Word" : "Words")}${figure(`${pangrams}/${perfect}`, `${pangrams > 1 ? "Pangrams" : "Pangram"}/Perfect`)}${figure(bingo ? 1 : 0, "Bingo")}</div>`;
}
const ranks = () => `<ol class="ranks" aria-label="Ranks">${RANKS.map(([name, share]) => `<li><span>${name}</span> <b>${points(share)}</b></li>`).join("")}</ol>`;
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
  keepDay(puzzle.date === info.latest ? "" : puzzle.date);

  $("puzzle").innerHTML = tool === "build" ? controls() + preview() : `
    <section class="summary" aria-label="Puzzle summary">${hive()}
      <div class="actions"><button type="button" class="button" id="printButton">Print To Play</button><button type="button" class="button" id="share">Share</button></div>
      ${figures()}
      ${ranks()}
    </section>
    ${tool === "grid" ? "" : controls()}
    ${tool === "grid" ? gridView() : sheetView()}`;
  refreshWords();
}

function controls() { // each choice carries a sample of what the boxes will show
  // Reveal All makes the hint mode off limits. It still shows what comes back.
  const off = attrs => state.all && /"(show|jumble)"/.test(attrs);
  const choice = (type, attrs, on, sample, label) => `<label><input type="${type}" ${attrs}${on ? " checked" : ""}${off(attrs) ? " disabled" : ""}><span><i aria-hidden="true">${sample}</i><em>${label}</em></span></label>`;
  // One or the other: two buttons joined into a switch. Buttons with a checkbox go on and off by themselves.
  const either = (name, chosen, label, list) => `<div class="switch" role="radiogroup" ${label}>${list.map(([value, sample, text]) => choice("radio", `name="${name}" value="${value}"`, value === chosen, sample, text)).join("")}</div>`;
  return `<section class="build" aria-labelledby="buildTitle">
      <h2 id="buildTitle">Build Your Sheet</h2>
      <div class="hints" role="group" aria-labelledby="hintMode">
        <div>${either("show", String(state.letters), 'aria-label="First letters"', [["1", "H", "First Letter"], ["2", "HO", "First Two"]])}${choice("checkbox", 'id="jumble"', state.jumble, jumbleFor("HONEY", "YNEHO"), "Jumbled")}</div>
        <p id="hintMode">Pick Your Hint Mode</p></div>
      ${SORT_BUTTONS ? `<div class="sorts">${either("sort", state.sort, 'aria-labelledby="sortMode"', [["letter", "A B C", "Sort By Letter"], ["length", "4 5 6", "Sort By Lengths"]])}
        <p id="sortMode">Pick Your Sort Mode</p></div>` : ""}
      <div class="alone">${choice("checkbox", 'id="lengths"', state.lengths, `${"HONEY".slice(0, state.letters)}<sup>5</sup>`, "Lengths")}</div>
      <div class="alone">${choice("checkbox", 'id="all"', state.all, "HONEY", "Reveal All")}</div>
    </section>`;
}

function preview() { // the first printed page, small. All of it is one link to the Bee Sheet with these choices.
  const link = linkWithChoices("sheet");
  if (state.all) link.searchParams.set("all", "1");
  return `<a class="preview" href="${link.href.replaceAll("&", "&amp;")}" aria-label="Make My Bee Sheet"><span class="button dark">Make My Bee Sheet</span>
    <span class="paper" inert><span id="preview"></span></span></a>`;
}
function fitPreview() { // a letter-size page, 816 by 1056, shrunk to the width it has
  const page = $("preview");
  if (page) page.style.transform = `scale(${page.parentElement.clientWidth / 816})`;
}
addEventListener("resize", fitPreview);

const wordButton = ([word, jumble]) =>
  `<button type="button" class="word" data-word="${word}" data-clue='${clueFor([word, jumble])}'><span></span>${state.lengths ? `<small aria-label="${word.length} letters">${word.length}</small>` : ""}<em></em></button>`;

function sheetView() { // one group below another, whichever way they're sorted
  const byLetters = state.sort === "letter";
  const heading = key => byLetters ? `<h2 class="letter${key === state.puzzle.center ? " center" : ""}">${key}</h2>` : `<h2>${key} Letters</h2>`;
  return `<div class="groups">${sortedGroups().map(([key, words]) => `<section><div class="group-head">${heading(key)}<span>${count(words.length)}</span></div>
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
  return `<div class="grid-view"><section><h2>Words By Letter And Length</h2><div class="scroll">${gridTable()}</div></section>
    <section><h2>Two Letter List</h2>${twoLetterList()}</section></div>`;
}
const twoLetterList = () => twoLetterStarts().map(list => `<p class="starts">${list.map(([two, n]) => `<span><b>${two}</b> ${n}</span>`).join("")}</p>`).join("");

function refreshWords() {
  document.querySelectorAll(".word").forEach(b => {
    const open = isOpen(b.dataset.word);
    b.firstElementChild.innerHTML = open ? b.dataset.word : b.dataset.clue;
    b.lastElementChild.textContent = pangramLabel(b.dataset.word);
    b.classList.toggle("open", open);
    const size = b.firstElementChild.textContent.length + (b.querySelector(".first") ? 1 : 0); // the gap takes some room
    b.classList.toggle("long", size > 8);
    b.classList.toggle("longest", size > 10);
    b.classList.toggle("giant", size > 12);
    b.setAttribute("aria-pressed", open);
  });
  renderPrint();
}

/* ───── Print: one letter-size page per worksheet, sized to fit ───── */

const PAGE = 725; // px left on the page for the worksheet, under the header

function qr(page) {
  const rows = state.puzzle.qr[page], size = rows.length;
  let path = "";
  rows.forEach((hex, y) => [...BigInt(`0x${hex}`).toString(2).padStart(size, "0")].forEach((bit, x) => { if (bit === "1") path += `M${x} ${y}h1v1h-1z`; }));
  return `<svg class="qr" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="Code that opens this puzzle online"><path d="${path}"></path></svg>`;
}
function printPage(title, body, page) {
  return `<section class="page"><header>${hive()}<div><h1>${title}</h1><p class="day">${niceDate(state.puzzle.date)}</p>${figures()}</div><div class="scan">${qr(page)}${page === "grid" ? "Scan To Open This Grid" : "Scan For Answers"}</div>${ranks()}</header>
    ${body}<p class="end">THE END</p>
    <footer><span>${SITE}</span><span>Made by Kevin Kolb. Not affiliated with The New York Times.</span></footer></section>`;
}

/* Boxes in rows, in the same groups as the screen. The largest jumbles run to a second page. */
function printBands(smallest, tallest) {
  const groups = sortedGroups();
  const heading = (key, n) => state.sort === "length" ? `${key}-Letter Words (${n})` : `${key} (${count(n)})`;
  let across, height;
  for (across of [4, 5]) {
    height = (PAGE - groups.length * 34) / groups.reduce((sum, [, words]) => sum + Math.ceil(words.length / across), 0);
    if (height >= smallest) break;
  }
  height = Math.max(smallest, Math.min(tallest, Math.floor(height)));
  return groups.map(([key, words]) => `<div class="band${height < 32 ? " tight" : ""}"><h2>${heading(key, words.length)}</h2>
    <div style="grid-template-columns:repeat(${across},minmax(0,1fr));grid-auto-rows:${height}px">${words.map(w =>
      `<div class="box${isOpen(w[0]) ? " open" : ""}${w[0].length > 10 ? " long" : ""}"><span>${isOpen(w[0]) ? w[0] : clueFor(w)}</span>${state.lengths ? `<small>${w[0].length}</small>` : ""}${printedLabel(w[0])}</div>`).join("")}</div></div>`).join("");
}
function printGrid() { // taller rows when there are fewer letters, so the page looks full
  const letters = twoLetterStarts().length;
  const row = Math.min(54, Math.floor((PAGE - 100) / (letters + 2 + letters * .75)));
  return `<div style="--row:${row}px"><h2>Words By Letter And Length</h2>${gridTable()}<h2>Two Letter List</h2>${twoLetterList()}</div>`;
}
function renderPrint() {
  const tool = state.tool === "build" ? "sheet" : state.tool;
  const body = tool === "grid" ? printGrid()
    : state.jumble && !state.all ? `<div class="jumbles">${printBands(32, 58)}</div>`
    : printBands(state.sort === "letter" ? 23 : 27, 48);
  $("print").innerHTML = printPage(toolName(), body, tool === "sheet" && state.jumble ? "jumble" : tool);
  if ($("preview")) $("preview").innerHTML = $("print").innerHTML;
  fitPreview();
}

/* ───── Share ───── */

async function share() {
  const { puzzle, tool } = state;
  const url = linkWithChoices(tool).href;
  const data = { title: toolName(), text: `${toolName()} for ${niceDate(puzzle.date)}`, url };
  if (navigator.share) {
    try { await navigator.share(data); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    $("share").textContent = "Link Copied";
  } catch {
    prompt("Copy this link:", url);
  }
  setTimeout(() => { if ($("share")) $("share").textContent = "Share"; }, 2000);
}

/* ───── Events ───── */

document.addEventListener("click", e => {
  const word = e.target.closest(".word"), button = e.target.closest("button");
  if (word) {
    const w = word.dataset.word;
    state.flipped.has(w) ? state.flipped.delete(w) : state.flipped.add(w);
    refreshWords();
  } else if (button) {
    if (button.id === "printButton") print();
    if (button.id === "share") share();
    if (button.id === "previous") goToDate(step(state.puzzle.date, -1));
    if (button.id === "next") goToDate(step(state.puzzle.date, 1));
  }
});
document.addEventListener("change", e => {
  if (e.target.id === "date") goToDate(e.target.value);
  if (["jumble", "all", "lengths"].includes(e.target.id)) {
    state[e.target.id] = e.target.checked;
    if (e.target.id === "jumble") state.flipped.clear();
    if (e.target.id === "all") [state.flipped, state.before] = state.all ? [new Set(), state.flipped] : [state.before, new Set()];
    saveOptions(); render(); $(e.target.id).focus();
  }
  if (e.target.name === "show") { state.letters = Number(e.target.value); state.flipped.clear(); saveOptions(); render(); document.querySelector("[name=show]:checked").focus(); }
  if (e.target.name === "sort") { state.sort = e.target.value; saveOptions(); render(); document.querySelector("[name=sort]:checked").focus(); }
});

readOptions(new URLSearchParams(location.search));
load();
