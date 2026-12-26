/* Loaded by the Ghost site (Settings, Code injection, Site header).
   Adds a short intro to the home page, and takes Bee Peek and Bee Jumble out of the menu. */
addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".nav-bee-peek, .nav-bee-jumble").forEach(item => item.remove());
  const main = document.querySelector(".home-template main");
  if (!main) return;

  main.insertAdjacentHTML("afterbegin", `
    <style>
      .toolbox-intro { max-width: 1200px; margin: 0 auto 48px; padding: 36px; background: #ffdc00; color: #1a1a1a; border-radius: 10px; font-family: system-ui, sans-serif; }
      .toolbox-intro p { margin: 0; font-size: clamp(22px, 3vw, 30px); line-height: 1.25; font-weight: 700; max-width: 24em; }
      @media (max-width: 600px) { .toolbox-intro { padding: 24px 18px; margin-bottom: 32px; } }
    </style>
    <section class="toolbox-intro">
      <p>Free hints and printable worksheets for the New York Times Spelling Bee.</p>
    </section>`);
});
