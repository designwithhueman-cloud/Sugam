// Flow replay (milestone 2) on fixtures: a passing flow, a broken button, a refused password field, a private address, a policy refusal.
// Needs: node fixture/server.mjs (port 4200) and ALLOW_PRIVATE_HOSTS=127.0.0.1:4200.
// Run: ALLOW_PRIVATE_HOSTS=127.0.0.1:4200 node --experimental-strip-types test/flow-engine.mjs
process.env.ALLOW_PRIVATE_HOSTS = `${process.env.ALLOW_PRIVATE_HOSTS || '127.0.0.1:4200'},127.0.0.1:4491,127.0.0.1:4492`;
const { parseFlow } = await import('../packages/contracts/index.ts'); const { runFlow } = await import('../packages/flow-engine/index.ts');
const results = []; const check = (n, ok, x = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };
const F = 'http://127.0.0.1:4200/flows/'; const mk = (id, steps, startUrl = F + 'start.html') => { const r = parseFlow({ id, name: id, startUrl, steps }); if (!r.ok) throw new Error(r.error); return r.flow; };

const good = await runFlow(mk('good', [
  { id: 'next', action: 'click', selector: '#next', expect: [{ type: 'url_contains', value: 'step2.html' }, { type: 'title_contains', value: 'step 2' }] },
  { id: 'name', action: 'fill', selector: '#name', value: 'Ada', expect: [{ type: 'hidden', selector: '#hello' }] },
  { id: 'show', action: 'click', selector: '#show', expect: [{ type: 'visible', selector: '#hello' }, { type: 'text_contains', selector: '#hello', text: 'Hello Ada' }] },
]));
check('a working flow passes every step and assertion, with the final URL recorded', good.status === 'passed' && good.steps.length === 4 && good.steps.every((s) => s.status === 'passed') && /step2\.html$/.test(good.steps.at(-1).urlAfter), good.steps.map((s) => `${s.stepId}:${s.status}`).join(' '));
check('assertions record what was observed', good.steps.find((s) => s.stepId === 'show').assertions.every((a) => a.passed && a.observed.length > 0));

const broken = await runFlow(mk('broken', [{ id: 'open', action: 'click', selector: '#broken', expect: [{ type: 'visible', selector: '#msg' }] }, { id: 'after', action: 'press', key: 'Tab' }]));
check('a button that does nothing fails its assertion, and the next step is skipped', broken.status === 'failed' && broken.steps.find((s) => s.stepId === 'open').status === 'failed' && broken.steps.find((s) => s.stepId === 'after').status === 'skipped', broken.steps.find((s) => s.stepId === 'open').error);
const missing = await runFlow(mk('missing', [{ id: 'x', action: 'click', selector: '#nope' }]));
check('a selector that is not on the page fails with a one-line reason', missing.status === 'failed' && !!missing.steps.find((s) => s.stepId === 'x').error && !/\n/.test(missing.steps.find((s) => s.stepId === 'x').error));

const pw = await runFlow(mk('pw', [{ id: 'next', action: 'click', selector: '#next' }, { id: 'pw', action: 'fill', selector: '#pw', value: 'hunter2' }]));
check('a password field is never filled: the step is blocked, not failed', pw.status === 'blocked' && pw.steps.find((s) => s.stepId === 'pw').status === 'blocked');
const pol = await runFlow(mk('pol', [{ id: 'next', action: 'click', selector: '#next' }]), { beforeStep: (s) => (s.action === 'click' ? { allow: false, reason: 'Policy: clicks are not allowed in this run.' } : { allow: true }) });
check('a beforeStep policy can refuse a step before it runs', pol.status === 'blocked' && pol.steps.find((s) => s.stepId === 'next').error === 'Policy: clicks are not allowed in this run.' && /start\.html$/.test(pol.steps[0].urlAfter));

let refused = null; try { await runFlow(mk('ssrf', [{ id: 'a', action: 'press', key: 'Tab' }], 'http://169.254.169.254/latest/meta-data/')); } catch (e) { refused = e; }
check('a private or metadata start address is refused before a browser is opened', !!refused && /blocked|not allowed|private|internal/i.test(refused.message + (refused.code ?? '')), refused?.message?.slice(0, 80));
let hop = null; try { hop = await runFlow(mk('hop', [{ id: 'g', action: 'goto', url: 'http://169.254.169.254/' }])); } catch (e) { hop = { err: e }; }
check('a goto step to a private address does not succeed', hop.err ? true : hop.steps.find((s) => s.stepId === 'g').status !== 'passed', hop.err ? 'threw' : hop.steps.find((s) => s.stepId === 'g').error);

check('the run records timing and no credentials', good.ms > 0 && !JSON.stringify(good).includes('hunter2'));
// ---- the ignored senders are a short, deliberate list ----
const { IGNORED_HOSTS, IGNORED_PATH_PREFIXES, mayMatter } = await import('../packages/flow-engine/ignored-senders.ts');
check('the ignored list is exactly the pinned one (change it here too, on purpose)', IGNORED_HOSTS.join() === 'google-analytics.com,analytics.google.com,googletagmanager.com,doubleclick.net,segment.io,segment.com,mixpanel.com,posthog.com,hotjar.com,hotjar.io,clarity.ms,sentry.io,plausible.io,amplitude.com,fullstory.com,facebook.com,cloudflareinsights.com,datadoghq.com,vercel-insights.com' && IGNORED_PATH_PREFIXES.join() === '/_vercel/insights', IGNORED_HOSTS.join());
check('listed senders and beacons are ignored, including subdomains', !mayMatter('https://eu.posthog.com/e', 'fetch') && !mayMatter('https://api.segment.io/v1/t', 'xhr') && !mayMatter('https://x.test/_vercel/insights/view', 'fetch') && !mayMatter('https://x.test/anything', 'ping'));
check('the site’s own requests, databases, payments and look-alike hosts still count', ['https://x.test/api', 'https://abc.supabase.co/rest/v1/rpc', 'https://api.stripe.com/v1', 'https://notposthog.com/e', 'https://posthog.com.evil.test/e'].every((u) => mayMatter(u, 'fetch')) && mayMatter('https://x.test/submit', 'document'));

// ---- a few senders are ignored only for their telemetry path, never for the whole host ----
const { IGNORED_HOST_PATHS } = await import('../packages/flow-engine/ignored-senders.ts');
check('the scoped list is exactly the pinned one: YouTube telemetry and two Google measurement paths (change it here too, on purpose)', IGNORED_HOST_PATHS.map((x) => `${x.host}${x.prefix}`).join() === 'youtube.com/youtubei/v1/log_event,youtube-nocookie.com/youtubei/v1/log_event,www.google.com/ccm/collect,www.google.com/rmkt/collect');
check('a YouTube telemetry beacon is ignored, from either host and their subdomains', !mayMatter('https://www.youtube.com/youtubei/v1/log_event?alt=json', 'xhr') && !mayMatter('https://www.youtube-nocookie.com/youtubei/v1/log_event', 'fetch') && !mayMatter('https://youtube.com/youtubei/v1/log_event', 'fetch'));
check('Google ad measurement beacons are ignored: only /ccm/collect and /rmkt/collect on www.google.com, with any trailing id', !mayMatter('https://www.google.com/ccm/collect', 'fetch') && !mayMatter('https://www.google.com/rmkt/collect/11264199177/123', 'fetch') && !mayMatter('https://www.google.com/ccm/collect?a=1', 'xhr'));
check('any other request to those hosts still counts, and so does a look-alike host', ['https://www.youtube.com/youtubei/v1/player', 'https://www.youtube.com/youtubei/v1/log_eventx/../next', 'https://www.youtube.com/watch?v=x', 'https://www.youtube-nocookie.com/embed/x', 'https://notyoutube.com/youtubei/v1/log_event', 'https://youtube.com.evil.test/youtubei/v1/log_event', 'https://jnn-pa.googleapis.com/$rpc/google.internal.waa.v1.Waa/GenerateIT', 'https://www.google.com/search?q=x', 'https://www.google.com/recaptcha/api2/reload', 'https://www.google.com/ccm/collectx', 'https://accounts.google.com/ccm/collect', 'https://www.google.com.evil.test/ccm/collect'].every((u) => mayMatter(u, 'xhr')));

// ---- replays only read ----
const http = await import('node:http'); const writes = { 4491: [], 4492: [] };
let html = `<!doctype html><title>t</title><p id="out"></p><button id="send">Refresh preview</button><button id="dead">Dead</button><script>
document.getElementById('send').onclick = async () => { try { await fetch('/api', { method: 'POST', body: 'x' }); document.getElementById('out').textContent = 'saved'; } catch (e) {} fetch('http://127.0.0.1:4492/api', { method: 'POST', mode: 'no-cors', body: 'y' }).catch(() => {}); };
document.getElementById('dead').onclick = () => { navigator.sendBeacon('/beacon', 'z'); };</script>`;
const servers = [4491, 4492].map((port) => { const s = http.createServer((q, res) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(q.method)) writes[port].push(`${q.method} ${q.url}`); res.writeHead(200, { 'content-type': 'text/html' }); res.end(q.url === '/' ? html : 'ok'); }); return s; });
await Promise.all(servers.map((s, i) => new Promise((r) => s.listen(4491 + i, '127.0.0.1', r))));
const P = 'http://127.0.0.1:4491/'; const send = [{ id: 'send', action: 'click', selector: '#send', expect: [{ type: 'text_contains', selector: '#out', text: 'saved' }] }];
const ro = await runFlow(mk('ro', send, P), { assertWaitMs: 1500 });
check('a replay sends no write request to any server', writes[4491].length === 0 && writes[4492].length === 0, JSON.stringify(writes));
check('a step that fails after a write was refused is “blocked” (could not check), not “failed”, and says why', ro.status === 'blocked' && /Avara only reads/.test(ro.steps.find((s) => s.stepId === 'send').error ?? ''), `${ro.status}: ${ro.steps.at(-1).error}`);
const dead = await runFlow(mk('dead', [{ id: 'dead', action: 'click', selector: '#dead', expect: [{ type: 'visible', selector: '#never' }] }], P), { assertWaitMs: 1500 });
check('a refused beacon does not excuse a real breakage: still “failed”', dead.status === 'failed', `${dead.status}: ${dead.steps.at(-1).error}`);
const login = await runFlow(mk('login', send, P), { testLogin: true, assertWaitMs: 1500 });
// The same click also tries a second address; that one is refused, so the run is "blocked" (could not check) even though its own write arrived.
check('a test login on this computer may write to its own origin only, never to another', login.status === 'blocked' && writes[4491].includes('POST /api') && writes[4492].length === 0 && /^Request refused: /.test(login.steps.find((s) => s.stepId === 'send').error ?? ''), `${login.status} ${JSON.stringify(writes)}`);
// A click that sends data and then LOOKS fine must not be reported as a pass: the server never got it.
html = `<!doctype html><title>t</title><p id="out"></p><button id="add">Add to list</button><button id="open">Show more</button><button id="count">Count this</button><script>
fetch('/on-load', { method: 'POST', body: 'a' }).catch(() => {});
document.getElementById('add').onclick = () => { document.getElementById('out').textContent = 'Added'; fetch('/add', { method: 'POST', body: 'x' }).catch(() => {}); };
document.getElementById('open').onclick = () => { document.getElementById('out').textContent = 'More'; };
document.getElementById('count').onclick = () => { document.getElementById('out').textContent = 'Counted'; navigator.sendBeacon('/beacon', 'z'); };</script>`;
const says = (id, value) => ({ id, action: 'click', selector: `#${id}`, expect: [{ type: 'text_contains', selector: '#out', text: value }] });
const optimistic = await runFlow(mk('optimistic', [says('add', 'Added'), says('open', 'More')], P), { assertWaitMs: 1500 });
const added = optimistic.steps.find((s) => s.stepId === 'add');
check('a click whose request was refused is not a plain pass: the run is “blocked” and the step says a request was refused', optimistic.status === 'blocked' && added.status === 'blocked' && /^Request refused: /.test(added.error ?? ''), `${optimistic.status}: ${added.status} ${added.error}`);
check('…the later steps still run, and a step that sent nothing passes', optimistic.steps.find((s) => s.stepId === 'open').status === 'passed');
const quiet = await runFlow(mk('quiet', [says('open', 'More'), says('count', 'Counted')], P), { assertWaitMs: 1500 });
check('a request made while the page loads, or a beacon, does not stop a run from passing', quiet.status === 'passed', `${quiet.status}: ${quiet.steps.map((s) => `${s.stepId}:${s.status}`).join(' ')}`);
const { blockedSummary, plainStep, compareRuns } = await import('../packages/flow-engine/insights.ts');
const said = blockedSummary(optimistic);
check('the summary says what happened in plain words, not “a safety rule stopped it”', /tried to send data/.test(said?.sentence ?? '') && !/safety rule|stopped before/.test(said?.sentence ?? ''), said?.sentence);
check('…and so does the step', /tried to send data/.test(plainStep(added) ?? ''), plainStep(added));
const cmp = compareRuns(quiet, optimistic);
check('…and comparing with an earlier pass calls it neither a regression nor a recovery', cmp.result === 'could_not_verify' && cmp.steps.every((c) => c.outcome !== 'skipped_for_safety'), `${cmp.result} ${JSON.stringify(cmp.steps)}`);

for (const s of servers) { s.closeAllConnections(); s.close(); }

const failed = results.filter((x) => !x).length; console.log(failed ? `\n${failed} FAILED` : '\nAll passed'); process.exit(failed ? 1 : 0);
