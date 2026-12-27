/* The newest puzzle on the home page. Loads after site.js. */
(async () => {
  const getJSON = async path => (await fetch(path, { cache: "no-cache" })).json();
  const { latest } = await getJSON("data/latest.json");
  const { letters, center, words, pangrams } = await getJSON(`data/${latest}.json`);
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const others = [...letters].filter(letter => letter !== center);
  const $ = id => document.getElementById(id);

  // The Spelling Bee changes at midnight in New York, a few hours before the new puzzle gets here
  if (latest !== new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" })) {
    $("today-title").textContent = "Latest puzzle";
    $("today-open").textContent = "Open the latest Bee Sheet";
  }
  $("today-date").textContent = new Date(`${latest}T12:00`).toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  $("today-letters").innerHTML = [...others.slice(0, 3), center, ...others.slice(3)]
    .map(letter => `<li${letter === center ? ' class="center"><span class="hidden">Center letter </span>' : ">"}${letter}</li>`).join("");
  $("today-count").textContent = `${count(words.length, "word")}, ${count(pangrams, "pangram")}`;
})().catch(err => console.error("Today's puzzle didn't load:", err)); // the button still works
