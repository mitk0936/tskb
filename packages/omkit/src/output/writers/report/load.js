/* omkit run report — what the page carries as it is, to unpack all the rest: the run, the page's
 * code and its styles are gzipped, as base64, each in a script block marked `data-gz`. Plain
 * script; report.js, the last of the code it unpacks, takes the run from `window.omkitData`. */
(function () {
  "use strict";
  const say = (text) => {
    document.getElementById("loader-step").textContent = text;
  };
  /** An element's packed content, as a response to read it from; its text is let go of. */
  function unpack(el) {
    const raw = atob(el.textContent);
    el.textContent = "";
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")));
  }
  const part = (id) => unpack(document.getElementById(id));
  function add(to, tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    to.append(el);
  }
  async function load() {
    if (typeof DecompressionStream === "undefined")
      return say(
        "This page needs a newer browser: Chrome 80, Edge 80, Safari 16.4 or Firefox 113, or later."
      );
    add(document.head, "style", await part("omkit-css").text());
    // an SVG, back to base64 as the other images are
    for (const el of document.querySelectorAll("[data-mime][data-gz]")) {
      let raw = "";
      for (const byte of new Uint8Array(await unpack(el).arrayBuffer()))
        raw += String.fromCharCode(byte);
      el.textContent = btoa(raw);
    }
    window.omkitData = await part("omkit-data").json();
    add(document.body, "script", await part("omkit-code").text());
  }
  try {
    const theme = localStorage.getItem("omkit-report-theme");
    if (theme) document.documentElement.dataset.theme = theme;
  } catch {
    /* storage may be unavailable on file:// */
  }
  load().catch((err) => say(`Could not open this run: ${(err && err.message) || err}`));
})();
