/* Loaded by the Ghost site (Settings, Code injection, Site header).
   Adds a short intro and the tool buttons to the home page, and takes Bee Peek out of the menu. */
addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".nav-bee-peek").forEach(item => item.remove());
  const main = document.querySelector(".home-template main");
  if (!main) return;

  const tools = "https://bee-box.github.io/bee-box/";
  main.insertAdjacentHTML("afterbegin", `
    <style>
      .toolbox-intro { max-width: 1200px; margin: 0 auto 48px; padding: 36px; background: #ffdc00; color: #1a1a1a; border-radius: 10px; font-family: system-ui, sans-serif; }
      .toolbox-intro p { margin: 0 0 22px; font-size: clamp(22px, 3vw, 30px); line-height: 1.25; font-weight: 700; max-width: 24em; }
      .toolbox-intro nav { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; }
      .toolbox-intro a { padding: 16px 18px; background: #fff; color: #1a1a1a; border: 2px solid #1a1a1a; border-radius: 8px; text-decoration: none; font-size: 16px; line-height: 1.35; }
      .toolbox-intro a:hover { background: #f4f3ee; }
      .toolbox-intro b { display: block; font-size: 20px; }
      @media (max-width: 600px) { .toolbox-intro { padding: 24px 18px; margin-bottom: 32px; } }
    </style>
    <section class="toolbox-intro">
      <p>Free hints and printable worksheets for the New York Times Spelling Bee.</p>
      <nav aria-label="Tools">
        <a href="${tools}sheet.html"><b>Bee Sheet</b>The first two letters of every word</a>
        <a href="${tools}jumble.html"><b>Bee Jumble</b>Every word, scrambled</a>
        <a href="${tools}grid.html"><b>Bee Grid</b>Word counts by letter and length</a>
      </nav>
    </section>`);
});
