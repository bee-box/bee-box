/* Loaded by every page of the Ghost site (Settings, Code injection, Site header).
   Ghost only sends the newsletter now, so visitors go on to the same page of the main site.
   Signup, sign-in, unsubscribe, account and email web-version pages stay in Ghost. */
(() => {
  const params = new URLSearchParams(location.search);
  const ghostOnly = ["action", "success", "uuid", "key", "token", "stripe", "gift", "preview", "newsletter", "errorMessage"].some(name => params.has(name))
    || location.hash.startsWith("#/")
    || /^\/(r|unsubscribe|members|email|p|content|ghost)(\/|$)/.test(location.pathname);
  if (!ghostOnly && window.top === window) location.replace("https://thecompletelyunauthorizedgamestoolbox.com" + location.pathname + location.hash);
})();
