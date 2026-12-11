// Helpers every backend leans on, and the widget's own settings.
const { test, eq, Shared } = require("../harness.js")

test("sentenceList punctuates by length and drops blanks", () => {
  eq(Shared.sentenceList([]), "")
  eq(Shared.sentenceList(["Mullvad"]), "Mullvad")
  eq(Shared.sentenceList(["Mullvad", "Windscribe"]), "Mullvad or Windscribe")
  eq(Shared.sentenceList(["Mullvad", "Windscribe", "OpenVPN"]),
    "Mullvad, Windscribe, or OpenVPN")
  eq(Shared.sentenceList([" Mullvad ", "", null, "Mullvad"]), "Mullvad")
  eq(Shared.sentenceList(["a", "b"], "and"), "a and b")
})

test("elide keeps short text and collapses whitespace", () => {
  eq(Shared.elide("  a   b  ", 10), "a b")
  eq(Shared.elide("abcdefghij", 10), "abcdefghij")
  eq(Shared.elide("abcdefghijk", 10), "abcdefghi…")
  eq(Shared.elide(null, 10), "")
})

test("pickSetup takes the hint and command from the first visible backend with a hint", () => {
  const entries = [
    { id: "proton", hint: "", command: "" },
    { id: "warp", hint: "Cloudflare WARP: accept its terms", command: "warp-cli registration show" },
    { id: "networkmanager", hint: "No profiles", command: undefined }
  ]
  eq(Shared.pickSetup(entries, []), { hint: "Cloudflare WARP: accept its terms", command: "warp-cli registration show" })
  // Hiding WARP moves to the next hint, and never pairs it with WARP's command.
  eq(Shared.pickSetup(entries, ["warp"]), { hint: "No profiles", command: "" })
  eq(Shared.pickSetup(entries, ["warp", "networkmanager"]), { hint: "", command: "" })
  // A detected backend has nothing to set up, whatever it says.
  eq(Shared.pickSetup([{ id: "warp", detected: true, hint: "start the service", command: "sudo systemctl enable --now warp-svc" }], []),
    { hint: "", command: "" })
  // A command without a hint is not offered.
  eq(Shared.pickSetup([{ id: "x", hint: "", command: "run me" }], []), { hint: "", command: "" })
})

test("applyPendingToggles marks only the flipped switch busy", () => {
  const toggles = [Shared.toggle("a", "A", "", false), Shared.toggle("b", "B", "", true)]
  const applied = Shared.applyPendingToggles(toggles, { a: true })
  eq(applied[0].value, true)
  eq(applied[0].busy, true)
  eq(applied[1].value, true)
  eq(applied[1].busy, false)
  eq(Shared.applyPendingToggles(toggles, null), toggles)
})

test("backend id lists round-trip through the comma-separated setting", () => {
  eq(Shared.parseBackendIds(" Proton , mullvad ,, proton "), ["proton", "mullvad"])
  eq(Shared.parseBackendIds(null), [])
  eq(Shared.joinBackendIds(["proton", "mullvad"]), "proton,mullvad")
  eq(Shared.toggleBackendId(["proton"], "mullvad"), ["proton", "mullvad"])
  eq(Shared.toggleBackendId(["proton", "mullvad"], "proton"), ["mullvad"])
})

test("parsePublicIp accepts address literals", () => {
  eq(Shared.parsePublicIp("1.2.3.4"), "1.2.3.4")
  eq(Shared.parsePublicIp("  8.8.8.8\n"), "8.8.8.8")
  eq(Shared.parsePublicIp("2001:DB8::1"), "2001:db8::1")
})

test("parsePublicIp rejects anything that is not one", () => {
  // A captive portal's login page, an error body, a spoofed answer with a
  // trailer: none of these are an exit address, and rendering one would be the
  // widget confirming a route it never saw.
  eq(Shared.parsePublicIp("<html>Sign in</html>"), "")
  eq(Shared.parsePublicIp("1.2.3.4 extra"), "")
  eq(Shared.parsePublicIp("999.1.1.1"), "")
  eq(Shared.parsePublicIp("deadbeef"), "")
  eq(Shared.parsePublicIp("1:2:::3"), "")
  eq(Shared.parsePublicIp("::1::2"), "")
  eq(Shared.parsePublicIp(""), "")
  eq(Shared.parsePublicIp(null), "")
  eq(Shared.parsePublicIp("1.2.3.4".padEnd(50, "0")), "")
})

test("mergeTargets concatenates tools in order and tags each row", () => {
  const rows = Shared.mergeTargets([
    { id: "networkmanager", connected: false, currentKey: "", targets: [
      { key: "work", label: "work", detail: "OpenVPN profile", args: ["up", "work"] }
    ] },
    { id: "amneziawg", connected: true, currentKey: "ru", targets: [
      { key: "ru", label: "ru", detail: "Connected" },
      { key: "work", label: "work", detail: "AmneziaWG profile" }
    ] }
  ])
  eq(rows.map(r => r.uid), ["networkmanager|work", "amneziawg|ru", "amneziawg|work"])
  eq(rows.map(r => r.current), [false, true, false])
  // The backend's own fields survive the copy, since connectTo may read them.
  eq(rows[0].args, ["up", "work"])
  eq(rows[0].backendId, "networkmanager")
})

test("mergeTargets marks nothing current for a tool that is down", () => {
  // A stale currentKey on a disconnected tool must not tick its row.
  const rows = Shared.mergeTargets([
    { id: "amneziawg", connected: false, currentKey: "ru", targets: [{ key: "ru", label: "ru" }] }
  ])
  eq(rows[0].current, false)
  eq(Shared.mergeTargets([]), [])
  eq(Shared.mergeTargets(null), [])
})

test("parseIpInfo takes the address and the country from ipinfo's answer", () => {
  // Real response from https://ipinfo.io/json, trimmed to the fields read.
  eq(Shared.parseIpInfo('{"ip":"171.97.254.92","city":"Bangkok","country":"TH","org":"AS17552 True Online"}'),
    { ip: "171.97.254.92", country: "TH" })
  eq(Shared.parseIpInfo('{"ip":"2001:DB8::1","country":"se"}'), { ip: "2001:db8::1", country: "SE" })
  // A bad country keeps the address; a bad address drops everything.
  eq(Shared.parseIpInfo('{"ip":"1.2.3.4","country":"<img src=x>"}'), { ip: "1.2.3.4", country: "" })
  eq(Shared.parseIpInfo('{"ip":"1.2.3.4"}'), { ip: "1.2.3.4", country: "" })
  eq(Shared.parseIpInfo('{"ip":"<b>1.2.3.4</b>","country":"SE"}'), { ip: "", country: "" })
  eq(Shared.parseIpInfo("<html>captive portal</html>"), { ip: "", country: "" })
  eq(Shared.parseIpInfo(""), { ip: "", country: "" })
  eq(Shared.parseIpInfo("null"), { ip: "", country: "" })
})

test("flagEmoji spells a country code in regional indicators", () => {
  eq(Shared.flagEmoji("SE"), "\u{1F1F8}\u{1F1EA}")
  eq(Shared.flagEmoji("vn"), "\u{1F1FB}\u{1F1F3}")
  eq(Shared.flagEmoji(""), "")
  eq(Shared.flagEmoji("SWE"), "")
  eq(Shared.flagEmoji("1A"), "")
})
