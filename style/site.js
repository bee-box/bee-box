/* On every page: the signup form, which sends to Ghost, and links meant for Ghost. */

const signupDialog = document.getElementById("subscribe");
const { ghost, news, domain } = document.querySelector(".signup").dataset;

function openSubscribe() {
  signupDialog.showModal();
  signupDialog.querySelector("input").focus();
}

document.addEventListener("click", e => {
  if (e.target.closest("[data-subscribe]")) {
    e.preventDefault();
    openSubscribe();
  } else if (e.target === signupDialog) {
    signupDialog.close(); // clicked outside the form
  }
});

// Ghost answers on one of these: its own subdomain once the domain points here, or the domain until then.
async function fetchToken(host) {
  const res = await fetch(`${host}/members/api/integrity-token/`);
  if (!res.ok || res.redirected) throw new Error(`No signup token from ${host}`);
  return { host, token: await res.text() };
}

document.querySelectorAll(".signup").forEach(form => form.addEventListener("submit", async e => {
  e.preventDefault();
  const note = form.querySelector(".signup-note"), button = form.querySelector("button");
  button.disabled = true;
  note.textContent = "Sending…";
  try {
    const site = await Promise.any([ghost, news, domain].map(fetchToken));
    const res = await fetch(`${site.host}/members/api/send-magic-link/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.email.value, emailType: "signup", integrityToken: site.token })
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).errors?.[0]?.message);
    form.querySelector("div").remove();
    note.textContent = "Almost done. Check your inbox and click the link to finish.";
    window.gtag?.("event", "sign_up");
  } catch (err) {
    console.error("Signup error:", err);
    note.innerHTML = `That didn't work. Please try again, or <a href="${ghost}/#/portal/signup">sign up here</a>.`;
    button.disabled = false;
  }
}));

// Older links open Ghost's sign-up or account window with a #/portal address
if (location.hash.startsWith("#/portal")) {
  location.hash.startsWith("#/portal/signup") || location.hash === "#/portal" ? openSubscribe() : location.replace(`${ghost}/${location.hash}`);
}
