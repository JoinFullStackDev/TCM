// Encrypts a one-off /lp page so it opens only with a password.
//
//   LP_PASSWORD='…' node scripts/lp-lock.mjs <source.html> <slug>
//
// Writes public/lp/<slug>/index.html (password form) and page.bin (the page,
// encrypted). This repo is public: never commit the source page or the
// password. Images next to the source page are inlined, so they are encrypted too.
//
// page.bin = 16-byte salt, 12-byte IV, AES-256-GCM ciphertext. The key is
// PBKDF2-SHA256 of the password, lowercased with everything but a-z0-9 removed,
// so capitals, spaces and dashes don't matter when it's typed on a phone. The
// file can be attacked offline, so use a long random password.
import { webcrypto as crypto } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';

const ITERATIONS = 600_000;
const [source, slug] = process.argv.slice(2);
const password = (process.env.LP_PASSWORD ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

if (!source || !/^[a-f0-9]{32,}$/.test(slug ?? '')) {
  console.error('Usage: LP_PASSWORD=… node scripts/lp-lock.mjs <source.html> <slug>');
  process.exit(1);
}
if (password.length < 16) {
  console.error('LP_PASSWORD needs at least 16 letters or digits.');
  process.exit(1);
}

const types = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const html = readFileSync(source, 'utf8').replace(/src="(?!data:|https?:)([^"]+)"/g, (match, src) => {
  const file = join(dirname(source), basename(src));
  const type = types[extname(file)];
  if (!type || !existsSync(file)) throw new Error(`Can't inline ${src}`);
  return `src="data:${type};base64,${readFileSync(file).toString('base64')}"`;
});

const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey(
  { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS },
  base,
  { name: 'AES-GCM', length: 256 },
  false,
  ['encrypt'],
);
const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(html)));

const form = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>Private proposal</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#f3f6fa,#0a1220);--card:light-dark(#fff,#101a2b);--line:light-dark(#c3cfdd,#304562);--fg:light-dark(#0f1c2e,#e5ecf6);--muted:light-dark(#4c5d72,#a0b0c6);--brand:light-dark(#2f70c5,#6b9ef0);--brand-fg:light-dark(#fff,#071631);--bad:light-dark(#b3232e,#f2777e)}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}
form{width:100%;max-width:400px;padding:28px;background:var(--card);border:1px solid var(--line);border-radius:16px;display:grid;gap:14px}
h1{margin:0;font-size:24px;line-height:1.2}p{margin:0;color:var(--muted);font-size:15px}label{font-size:14px;font-weight:600}
input,button{width:100%;height:46px;border-radius:10px;font:inherit}
input{padding:0 12px;border:1px solid var(--line);background:var(--bg);color:var(--fg)}
button{border:0;background:var(--brand);color:var(--brand-fg);font-weight:600;cursor:pointer}button:disabled{opacity:.6;cursor:default}
:focus-visible{outline:3px solid var(--brand);outline-offset:2px}#msg{min-height:1.5em;font-size:14px;color:var(--bad)}
</style></head>
<body><form id="f"><h1>Private proposal</h1><p>Enter the password to view it. If you don't have one, ask Spencer.</p>
<label for="pw">Password</label><input id="pw" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required autofocus aria-describedby="msg">
<button id="go">View proposal</button><p id="msg" role="alert"></p></form>
<noscript><p>Turn on JavaScript to view this page.</p></noscript>
<script>
(() => {
  const $ = (id) => document.getElementById(id)
  const store = "lp:${slug}"
  const saved = { get() { try { return sessionStorage.getItem(store) } catch { return null } }, set(v) { try { v ? sessionStorage.setItem(store, v) : sessionStorage.removeItem(store) } catch {} } }
  let file
  async function open(typed) {
    const password = typed.toLowerCase().replace(/[^a-z0-9]/g, "")
    $("go").disabled = true; $("go").textContent = "Opening…"; $("msg").textContent = ""
    let problem = "The page didn't load. Check your connection and try again."
    try {
      if (!file) { const r = await fetch("/lp/${slug}/page.bin"); if (!r.ok) throw 0; file = new Uint8Array(await r.arrayBuffer()) }
      problem = "That password isn't right. Check it and try again."
      const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"])
      const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: file.slice(0, 16), iterations: ${ITERATIONS} }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"])
      const html = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: file.slice(16, 28) }, key, file.slice(28)))
      saved.set(password)
      document.open(); document.write(html); document.close()
    } catch {
      saved.set(null)
      $("go").disabled = false; $("go").textContent = "View proposal"; $("msg").textContent = problem; $("pw").select()
    }
  }
  $("f").addEventListener("submit", (e) => { e.preventDefault(); open($("pw").value) })
  // Stay unlocked when the tab is refreshed.
  const again = saved.get(); if (again) open(again)
})()
</script></body></html>
`;

const out = join('public', 'lp', slug);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), form);
writeFileSync(join(out, 'page.bin'), Buffer.concat([salt, iv, sealed]));
console.log(`Locked ${source} into ${out} (${sealed.length} bytes)`);
