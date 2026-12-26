/* The date selector on the Newsletter page and on each day's newsletter. Loads after site.js. */
(async () => {
  const base = document.querySelector(".tabs [data-go=newsletter]").pathname.replace("newsletter/", "");
  const pages = await (await fetch(`${base}newsletters.json`, { cache: "no-cache" })).json();
  const days = Object.keys(pages).sort(), latest = days.at(-1);
  const picker = document.getElementById("date"), previous = document.getElementById("previous"), next = document.getElementById("next");
  const asked = new URLSearchParams(location.search).get("date");
  const niceDate = d => new Date(`${d}T12:00`).toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const open = day => { location.href = base.replace(/\/$/, "") + pages[day]; };

  if (pages[asked]) return location.replace(base.replace(/\/$/, "") + pages[asked]);
  const missing = /^\d{4}-\d{2}-\d{2}$/.test(asked || "");
  const day = missing ? asked : picker.defaultValue || latest;
  const before = days.filter(d => d < day).at(-1), after = days.find(d => d > day);
  picker.value = day;
  picker.min = days[0];
  picker.max = latest;
  document.getElementById("when").textContent = niceDate(day);
  previous.disabled = !before;
  next.disabled = !after;
  previous.addEventListener("click", () => open(before));
  next.addEventListener("click", () => open(after));
  picker.addEventListener("change", () => {
    if (!/^20\d\d-/.test(picker.value)) return; // still typing the year
    pages[picker.value] ? open(picker.value) : location.assign(`${base}newsletter/?date=${picker.value}`);
  });
  if (missing) {
    const note = document.getElementById("missing");
    note.textContent = `There's no newsletter for ${niceDate(day)}. The first one went out on ${niceDate(days[0])}.`;
    note.hidden = false;
  }
  keepDay(day === latest ? "" : day);
})();
