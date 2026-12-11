.pragma library

// Helpers every backend leans on, and the widget's own settings. Anything here
// is by definition not one tool's problem: a parser or row-builder that only
// one backend calls belongs in that backend's file instead.

// Nerd Font glyphs are built from codepoints instead of raw characters so the
// file survives editing tools that mangle multi-byte sequences.
var GLYPH_VPN = String.fromCodePoint(0xF0582)
var GLYPH_CHECK = String.fromCodePoint(0xF012C)
var GLYPH_LOCK = String.fromCodePoint(0xF033E)
var GLYPH_BOLT = String.fromCodePoint(0xF04C5)
var GLYPH_DICE = String.fromCodePoint(0xF01D5)
var GLYPH_SWAP = String.fromCodePoint(0xF04E1)
var GLYPH_SHIELD = String.fromCodePoint(0xF0498)
// A shield with a lock in it: reads as neither the bare shield WireGuard uses
// nor the bare padlock OpenVPN does, which is the point — the three sit next
// to each other in the same list.
var GLYPH_SHIELD_LOCK = String.fromCodePoint(0xF099D)
// The bar and hero icon: a locked shield while a tunnel is up, an open outline
// one while nothing is. md-vpn (GLYPH_VPN) reads as an abstract knot rather
// than as protection, and one glyph for both states left only the dimming to
// tell them apart.
var GLYPH_VPN_ON = String.fromCodePoint(0xF099D)
var GLYPH_VPN_OFF = String.fromCodePoint(0xF199B)
var GLYPH_CHEVRON_DOWN = String.fromCodePoint(0xF0140)
var GLYPH_CHEVRON_UP = String.fromCodePoint(0xF0143)
var GLYPH_COG = String.fromCodePoint(0xF0493)

// ----------------------------------------------------------------- shared

// The exit address lookup answers with a bare address and nothing else. A
// captive portal's login page, a proxy's error body, or anything else that
// came back with it is not an answer — and this is the one number a user reads
// to decide whether the tunnel is carrying their traffic, so rendering
// whatever arrived would be the widget confirming a route it never saw.
// Returns "" for anything that is not an address literal.
function parsePublicIp(raw) {
  var text = String(raw || "").trim()
  // Longest possible IPv6 text form; anything longer is not an address.
  if (text === "" || text.length > 45) return ""

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(text)) {
    var octets = text.split(".")
    for (var i = 0; i < octets.length; i++) {
      if (parseInt(octets[i], 10) > 255) return ""
    }
    return text
  }

  // IPv6 has too many legal spellings to re-implement here, so this checks the
  // alphabet and the shape rather than the grouping.
  if (/^[0-9a-fA-F:]+$/.test(text) && text.indexOf("::") === text.lastIndexOf("::")) {
    if (text.indexOf(":") !== -1 && !/:::/.test(text)) return text.toLowerCase()
  }
  return ""
}

function elide(text, limit) {
  var value = String(text || "").replace(/\s+/g, " ").trim()
  return value.length > limit ? value.substring(0, limit - 1) + "…" : value
}

// "a", "a or b", "a, b, or c". Used for the line listing what a user could
// install, which is assembled from the backends rather than written out, so
// that adding one cannot leave the sentence naming a shorter list than the
// widget actually supports.
function sentenceList(items, conjunction) {
  var parts = []
  for (var i = 0; i < (items || []).length; i++) {
    var item = String(items[i] || "").trim()
    if (item !== "" && parts.indexOf(item) === -1) parts.push(item)
  }
  var word = conjunction || "or"
  if (parts.length === 0) return ""
  if (parts.length === 1) return parts[0]
  if (parts.length === 2) return parts[0] + " " + word + " " + parts[1]
  return parts.slice(0, -1).join(", ") + ", " + word + " " + parts[parts.length - 1]
}

function detail(label, value) {
  return { label: label, value: String(value || "") }
}

// A tool setting the panel can flip. The value is always what the tool last
// reported, never something the widget stores — nothing here owns a setting.
function toggle(key, label, description, value) {
  return { key: key, label: label, detail: description, value: value === true, busy: false }
}

// A toggle the user just flipped shows the new position and a busy marker until
// the tool confirms it, so the switch does not sit still under the click.
function applyPendingToggles(toggles, pending) {
  if (!pending) return toggles
  return toggles.map(function(entry) {
    if (pending[entry.key] === undefined) return entry
    return { key: entry.key, label: entry.label, detail: entry.detail, value: pending[entry.key] === true, busy: true }
  })
}

// The favourite-countries setting, split and upper-cased. Shared because every
// tool reads the same setting, though not in the same way: Proton and Mullvad
// take the two-letter codes literally, while Windscribe names regions rather
// than countries and matches these against those names. The parsing is common
// to all of them; what a match means is the backend's own business.
function favoriteCodes(raw) {
  var codes = []
  var parts = String(raw || "").split(",")
  for (var i = 0; i < parts.length; i++) {
    var code = parts[i].trim().toUpperCase()
    if (code !== "" && codes.indexOf(code) < 0) codes.push(code)
  }
  return codes
}

// --------------------------------------------------------- widget settings

// Which tools the user told the widget to ignore, stored as one comma-separated
// string so the setting stays hand-editable in shell.json and in Omarchy's own
// settings dialog, which has no array field.
function parseBackendIds(raw) {
  var ids = []
  var parts = String(raw || "").split(",")
  for (var i = 0; i < parts.length; i++) {
    var id = parts[i].trim().toLowerCase()
    if (id !== "" && ids.indexOf(id) === -1) ids.push(id)
  }
  return ids
}

// The setup hint the panel shows in place of "install a VPN tool", and the
// command that clears it. Both come from the same backend — the first visible,
// undetected one with a hint — so the line and what clicking it runs never
// disagree. A detected backend's hint is ignored: the contract says a hint
// explains why a tool is not detected, and `setup` over IPC runs the command
// without the panel's own check that nothing is listed. The controller passes
// plain { id, detected, hint, command } entries, read in its own binding.
function pickSetup(entries, hiddenIds) {
  for (var i = 0; i < entries.length; i++) {
    var entry = entries[i]
    if (entry.detected === true) continue
    if (hiddenIds.indexOf(String(entry.id)) !== -1) continue
    var hint = entry.hint === undefined || entry.hint === null ? "" : String(entry.hint)
    if (hint === "") continue
    var command = entry.command === undefined || entry.command === null ? "" : String(entry.command)
    return { hint: hint, command: command }
  }
  return { hint: "", command: "" }
}

function joinBackendIds(ids) {
  return ids.join(",")
}

function toggleBackendId(ids, id) {
  var next = []
  var found = false
  for (var i = 0; i < ids.length; i++) {
    if (ids[i] === id) found = true
    else next.push(ids[i])
  }
  if (!found) next.push(id)
  return next
}

// ------------------------------------------------------------ unified list

// Every visible tool's targets as one list, in backend order, so the panel can
// show "my VPNs" instead of one tool at a time behind a switcher. Each row is a
// shallow copy of the backend's own target with three fields added:
//   backendId  which tool owns it — the panel routes the click back through it
//   uid        backendId + "|" + key; keys are only unique within one tool
//              (two tools may both call a profile "work")
//   current    this row is the tunnel that is up, judged by its own tool
// The controller passes plain { id, targets, currentKey, connected } entries,
// read in its own binding so the binding tracks them.
function mergeTargets(entries) {
  var rows = []
  for (var i = 0; i < (entries || []).length; i++) {
    var entry = entries[i]
    var targets = entry.targets || []
    var currentKey = entry.connected === true && entry.currentKey ? String(entry.currentKey) : ""
    for (var j = 0; j < targets.length; j++) {
      var target = targets[j]
      var row = {}
      for (var name in target) row[name] = target[name]
      row.backendId = String(entry.id)
      row.uid = row.backendId + "|" + String(target.key)
      row.current = currentKey !== "" && String(target.key) === currentKey
      rows.push(row)
    }
  }
  return rows
}

// ------------------------------------------------------------- exit country

// ipinfo.io/json answers with the exit address and, among other fields, its
// two-letter country. Both are checked before they are believed, for the same
// reason parsePublicIp is strict: this is the line a user reads to decide where
// their traffic comes out. A body that is not JSON, or an address that is not
// an address, gives { ip: "", country: "" }; a missing or malformed country
// keeps the address and drops only the flag.
function parseIpInfo(raw) {
  var empty = { ip: "", country: "" }
  var text = String(raw || "")
  // A real answer is a few hundred bytes; anything far larger is not one.
  if (text === "" || text.length > 8192) return empty
  var data
  try { data = JSON.parse(text) } catch (e) { return empty }
  if (!data || typeof data !== "object") return empty
  var ip = parsePublicIp(typeof data.ip === "string" ? data.ip : "")
  if (ip === "") return empty
  var country = typeof data.country === "string" ? data.country.trim().toUpperCase() : ""
  if (!/^[A-Z]{2}$/.test(country)) country = ""
  return { ip: ip, country: country }
}

// "SE" → 🇸🇪: a flag emoji is the country code spelled in regional indicator
// letters. Anything that is not two ASCII letters gives "".
function flagEmoji(code) {
  var c = String(code || "").toUpperCase()
  if (!/^[A-Z]{2}$/.test(c)) return ""
  return String.fromCodePoint(0x1F1E6 + c.charCodeAt(0) - 65, 0x1F1E6 + c.charCodeAt(1) - 65)
}
