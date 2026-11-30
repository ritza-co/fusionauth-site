// Minimal JWT payload decoder, replacing the vendored ~100 line UMD build.
// All this page needs is the id_token payload (email for display), which is
// plain base64url JSON. Browsers ship atob natively, so the polyfill,
// AMD/UMD wrapper, and header-decoding options in jwt-decode.js earned
// nothing here. Kept as a window global under the same jwt_decode name so
// public/todos.js needs no changes.
function jwt_decode(token) {
  if (typeof token !== "string") throw new Error("Invalid token specified");
  const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const padded = payload + "=".repeat((4 - payload.length % 4) % 4);
  const json = atob(padded).split("").map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  return JSON.parse(decodeURIComponent(json));
}

window.jwt_decode = jwt_decode;
