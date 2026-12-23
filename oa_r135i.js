// R135 v6: login (storageState reuse or email OTP) -> CavalierGPT query with robust composer handling
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
let pw; try { pw = require('patchright'); } catch (e) { pw = require('playwright'); }
const { chromium } = pw;
const OUT = '/tmp/out'; fs.mkdirSync(OUT, { recursive: true });
const EMAIL = process.env.OA_EMAIL || 'alfredp2p.envio+gpt1@gmail.com';
const PASS = process.env.OA_PASS || 'Jx9#mLq2Tv7$';
const GH = process.env.GH_TOKEN || '';
const REPO = process.env.REPO || 'dateng2024/web-check-175';
const log = (...a) => console.log(`[${new Date().toISOString()}]`, ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const save = (n, s) => fs.writeFileSync(path.join(OUT, n), s);
async function pageText(page) { return (await page.evaluate(() => document.body ? document.body.innerText : '').catch(() => '')).replace(/\s+/g, ' '); }
async function snap(page, tag) { const t = await pageText(page); log(tag, 'URL', page.url(), '| TEXT', t.slice(0, 500)); return t; }
function imapCall(args) {
  try { const out = execFileSync('python3', [path.join(process.cwd(), 'imap_code.py'), ...args], { timeout: 60000, encoding: 'utf8' }); return JSON.parse(out.trim().split('\n').pop()); }
  catch (e) { log('imap err', String(e.stderr || e.message).slice(0, 160)); return null; }
}
function imapCode(baseline) {
  const r = imapCall(['find', String(baseline)]);
  if (r && r.found && r.found.length) for (let i = r.found.length - 1; i >= 0; i--) { const f = r.found[i]; if (f.codes && f.codes.length) { log('IMAP_EMAIL', JSON.stringify({ uid: f.uid, from: f.from, subject: f.subject, codes: f.codes.slice(0, 4) })); return { code: f.codes[0], uid: f.uid }; } }
  return null;
}
async function clickTurnstile(page) {
  for (const f of page.frames()) {
    if (!/challenges\.cloudflare\.com|cloudflare/i.test(f.url())) continue;
    try { const el = await f.frameElement(); const bb = await el.boundingBox(); if (bb && bb.width > 50) { log('turnstile frame', JSON.stringify({ x: Math.round(bb.x), y: Math.round(bb.y), w: Math.round(bb.width), h: Math.round(bb.height) })); await page.mouse.click(bb.x + 30, bb.y + Math.min(bb.height / 2, 40)); log('turnstile clicked'); return true; } } catch (e) {}
  }
  try { await page.evaluate(() => { try { window.turnstile && window.turnstile.execute && window.turnstile.execute(); } catch (e) {} }); } catch (e) {}
  return false;
}
const CODE_SEL = 'input[name=code], input[autocomplete="one-time-code"], input[placeholder="Code"]';
async function hasCodeInput(page) { return (await page.locator(CODE_SEL).count()) > 0; }
async function fetchPreState() {
  try { const r = await fetch(`https://raw.githubusercontent.com/${REPO}/main/state_r135.json?t=${Date.now()}`); if (r.status === 200) { const j = await r.json(); if (j && j.cookies && j.cookies.length) return j; } } catch (e) { log('prestate err', e.message); }
  return null;
}
(async () => {
  let browser = null;
  const tries = [
    { channel: 'chrome', headless: false, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--start-maximized'] },
    { executablePath: '/usr/bin/google-chrome', headless: false, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--start-maximized'] },
    { executablePath: '/usr/bin/chromium', headless: false, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--start-maximized'] },
  ];
  for (const o of tries) { try { browser = await chromium.launch(o); break; } catch (e) { log('launch try fail', JSON.stringify(o).slice(0, 80), String(e.message).slice(0, 120)); } }
  if (!browser) throw new Error('no browser');
  log('launched', await browser.version(), 'platform', process.platform);
  const pre = await fetchPreState();
  log('PRESTATE', !!pre);
  const ctxOpts = { locale: 'en-US', viewport: { width: 1366, height: 900 } };
  if (pre) ctxOpts.storageState = pre;
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.on('response', r => { if (/auth\.openai|chatgpt\.com\/backend-api/.test(r.url()) && r.status() >= 400) log('RESP', r.status(), r.url().slice(0, 120)); });
  page.on('response', async r => { const u=r.url(); if (/hudsonrock|cavalier/i.test(u)) { let b=''; try { b=(await r.text()).slice(0,800); } catch(e){} log('CAV_RESP', r.status(), u.slice(0,150), b.replace(/\s+/g,' ').slice(0,600)); } else if (/backend-api\/conversation/.test(u)) { log('CONV_RESP', r.status(), u.slice(0,100)); } });
  try {
    let loggedIn = false;
    if (pre) {
      await page.goto('https://chatgpt.com/', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(e => log('goto home err', e.message));
      await sleep(10000);
      const t = await snap(page, 'PRESTATE_HOME');
      if (!/\/auth\/login/.test(page.url()) && !/Log in or sign up/.test(t)) { loggedIn = true; log('PRESTATE_LOGGED_IN'); }
    }
    if (!loggedIn) {
      await page.goto('https://chatgpt.com/auth/login_with?callback_path=/', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(e => log('gotoerr', e.message));
      let text = '';
      for (let i = 0; i < 40; i++) {
        await sleep(3000); text = await pageText(page);
        if (await page.locator('input[type=email], input[name=email]').count()) break;
        if (/Just a moment|Performing security verification|Verify you are human/i.test(text)) { if (i % 3 === 0) await clickTurnstile(page); continue; }
        if (i > 4 && /Welcome back|Log in|Sign up|Email address/i.test(text)) break;
      }
      await snap(page, 'S0');
      const nx0 = imapCall(['next']); const baseUid0 = (nx0 && nx0.uidnext) ? nx0.uidnext : 159000; log('BASE_UID', baseUid0);
      if (await page.locator('input[type=email], input[name=email]').count() === 0) { log('NO EMAIL INPUT'); save('fail.html', await page.content()); await browser.close(); return; }
      await page.fill('input[type=email], input[name=email]', EMAIL); await sleep(400);
      await page.locator('button[type=submit]').first().click(); await sleep(6000);
      text = await snap(page, 'S1');
      if (await page.locator('input[type=password]').count() > 0) {
        const pws = page.locator('input[type=password]'); const n = await pws.count();
        for (let i = 0; i < n; i++) await pws.nth(i).fill(PASS).catch(() => {});
        await page.locator('button[type=submit]').first().click().catch(() => {}); await sleep(9000); text = await snap(page, 'S2');
        if (/Incorrect email address or password/i.test(text)) {
          log('PW_WRONG -> signup fallback');
          const su = page.locator('a:has-text("Sign up"), button:has-text("Sign up")').first(); if (await su.count()) { await su.click().catch(() => {}); await sleep(6000); }
          if (await page.locator('input[type=email], input[name=email]').count() > 0) { await page.fill('input[type=email], input[name=email]', EMAIL); await sleep(300); await page.locator('button[type=submit]').first().click().catch(() => {}); await sleep(6000); }
          text = await snap(page, 'S2b');
        } else if (!/auth\.openai\.com/.test(page.url())) { loggedIn = true; log('PW_LOGIN_OK'); }
      }
      // wait for code input
      for (let i = 0; i < 25 && !loggedIn && !(await hasCodeInput(page)); i++) {
        await sleep(3000); text = await pageText(page);
        if (/security verification|Performing|Verify you are human/i.test(text)) await clickTurnstile(page);
        await snap(page, 'W' + i);
      }
      if (!loggedIn && await hasCodeInput(page)) {
        log('CODE_PAGE_REACHED'); save('codepage.html', await page.content());
        const resend = page.locator('button:has-text("Resend"), a:has-text("Resend")').first();
        if (await resend.count()) { await resend.click().catch(e => log('resend err', e.message)); log('RESEND_CLICKED'); }
        let code = null;
        for (let i = 0; i < 30 && !code; i++) { await sleep(4000); const r = imapCode(baseUid0); if (r) { code = r.code; log('GOT_CODE', code, 'poll', i); } }
        if (!code) { log('NO_CODE_FROM_IMAP'); save('nocode2.html', await page.content()); }
        else {
          await page.locator(CODE_SEL).first().fill(code); await sleep(300);
          await page.locator('button[type=submit]').first().click().catch(() => {}); await sleep(9000); text = await snap(page, 'S3');
          if (/We couldn't send your code|couldn.t send/i.test(text)) log('OTP_SEND_FAIL_MSG');
        }
      } else if (!loggedIn) { log('NO_CODE_INPUT_FINAL'); save('nocode.html', await page.content()); }
      // onboarding loop
      for (let i = 0; i < 10 && !loggedIn; i++) {
        const t = await snap(page, 'OB' + i);
        if (/chatgpt\.com/.test(page.url()) && !/auth\.openai\.com|\/auth\//.test(page.url())) { loggedIn = true; break; }
        if (/security verification|Performing|Verify you are human/i.test(t)) { await clickTurnstile(page); await sleep(4000); continue; }
        const nameInp = page.locator('input[name=name], input[placeholder*="name" i]');
        if (await nameInp.count() > 0) await nameInp.first().fill('Alfred Pay').catch(() => {});
        const ageInp = page.locator('input[placeholder="Age"], input[name=age], input[autocomplete="off"][inputmode="numeric"]');
        if (await ageInp.count() > 0) await ageInp.first().fill('36').catch(() => {});
        const btn = page.locator('button:visible').filter({ hasText: /^(Continue|Next|Okay|OK|Done|Finish|Skip|Skip for now|I'll do this later|Let's go|Start|Agree|Confirm|Log in|Sign up)$/i }).first();
        if (await btn.count()) { await btn.click().catch(() => {}); await sleep(6000); }
        else { const anyBtn = page.locator('button[type=submit]:visible').first(); if (await anyBtn.count()) { await anyBtn.click().catch(() => {}); await sleep(6000); } else break; }
      }
      if (/chatgpt\.com/.test(page.url()) && !/auth\.openai\.com|\/auth\//.test(page.url())) loggedIn = true;
      save('after_login.html', await page.content());
      try { save('state.json', JSON.stringify(await ctx.storageState())); log('STATE_SAVED'); } catch (e) {}
    }
    log('LOGGED_IN', loggedIn, 'URL', page.url());
    // v10: explore /plugins directory and GPT page "Explore plugins" to check Cavalier plugin availability for this account
    await snap(page, 'HOME');
    const p2 = await ctx.newPage();
    await p2.goto('https://chatgpt.com/plugins', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(e => log('goto plugins err', e.message));
    await sleep(12000);
    await snap(p2, 'PLUGINS');
    save('plugins.html', await p2.content());
    try { await p2.screenshot({ path: path.join(OUT, 'plugins.png'), fullPage: false }); } catch (e) {}
    const ptext = await pageText(p2);
    log('PLUGINS_HAS_CAVALIER', /cavalier/i.test(ptext), 'len', ptext.length);
    // try search box
    const inp = p2.locator('input[type=search], input[placeholder*="Search" i], input[role="searchbox"], input[type=text]').first();
    if (await inp.count()) { await inp.click({ timeout: 5000 }).catch(() => {}); await inp.fill('Cavalier').catch(() => {}); await sleep(5000); log('PLUGINS_SEARCH', (await pageText(p2)).slice(0, 800)); save('plugins_search.html', await p2.content()); }
    await p2.close();
    const p3 = await ctx.newPage();
    await p3.goto('https://chatgpt.com/g/g-Rddxw5Vyc', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(e => log('goto gpt2 err', e.message));
    await sleep(9000);
    await snap(p3, 'GPT2');
    const ex = p3.locator('button:has-text("Explore plugins"), a:has-text("Explore plugins")').first();
    if (await ex.count()) { await ex.click({ timeout: 8000 }).catch(e => log('ex click err', e.message.slice(0, 100))); await sleep(7000); await snap(p3, 'AFTER_EXPLORE'); log('AFTER_EXPLORE_URL', p3.url()); save('after_explore.html', await p3.content()); }
    else log('NO_EXPLORE_BTN');
    await browser.close();
  } catch (e) { return { err: String(e) }; }
        }, { hdrs, body: g });
        log('GIZMO_RES', JSON.stringify({ status: res.status, cid: res.cid, head: (res.head || '').slice(0, 300), err: res.err }).slice(0, 800));
        save('gizmo_res.json', JSON.stringify(res).slice(0, 60000));
        log('GIZMO_FINAL', (res.finalText || '').slice(0, 4000));
        save('answer.json', JSON.stringify({ ts: new Date().toISOString(), req: g, res: { status: res.status, cid: res.cid, finalText: res.finalText } }, null, 2));
        save('answer.txt', res.finalText || '');
      }
    } else { save('f_noconv.html', await page.content()); save('answer.json', JSON.stringify({ msgs: [] })); }
    await browser.close();
  } catch (e) {
    log('FATAL', String(e && e.stack || e));
    try { save('fatal.html', await page.content()); save('fatal.txt', await pageText(page)); } catch (x) {}
    await browser.close().catch(() => {});
    process.exit(1);
  }
})();
