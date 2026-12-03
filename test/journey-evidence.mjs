// Journey pairing and replay, on a single-page-app fixture shaped like the Framer portfolio that exposed the bug:
//   - a project card whose title contains the word “Support” (“…Reduce Support Volume”) is not a Contact journey, and it is named for the card;
//   - every suggested success condition comes from the click: false on the page before it, true on the page after, so a heading, footer or title that
//     the whole site shares (“Hey, I’m Mukul”, #contact-1) is never offered as proof of arriving;
//   - a click whose address changes a moment later is not reported as a failure (the saved Contact flow failed with “Expected url contains was not true:
//     <the home page>” while its own step already showed the new address).
// Run: node --experimental-strip-types test/journey-evidence.mjs
import http from 'node:http';
const PORT = 4373; process.env.ALLOW_PRIVATE_HOSTS = `127.0.0.1:${PORT}`;
const J = await import('../packages/flow-engine/journeys.ts'); const { discover } = await import('../packages/flow-engine/discover.ts'); const { runFlow } = await import('../packages/flow-engine/index.ts'); const { parseFlow } = await import('../packages/contracts/index.ts');
const results = []; const check = (n, ok, x = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`); };

// ---- pairing, from the real card ----
const P = (linkText, path = '/x', title = '', h1 = '') => J.purposeOf({ linkText, path, title, h1 });
check('the CIBC card (“…Reduce Support Volume CIBC”) is not a Contact journey', P('Gamifying Self-Service to Reduce Support Volume CIBC', '/work/gamified-self-service-driving-adoption-and-efficiency', 'Design with Hueman', "Hey, I'm Mukul") === 'other');
check('real contact links still are: Contact, Contact us, Get in touch, Support, Help, Customer support', ['Contact', 'Contact us', 'Get in touch', 'Support', 'Help', 'Customer support'].every((t) => P(t) === 'contact'));
check('a short call to action still decides the purpose, a long descriptive title does not', P('Book a call') === 'booking' && P('Our approach to booking and scheduling for a very large bank') === 'other');

// ---- suggestions come from the click (pure, with the shapes read from the real homepage) ----
const home = { url: 'https://mukultrikha.framer.website/', title: 'Design with Hueman', h1: "Hey, I'm Mukul", keyElement: { selector: '#contact-1', label: 'contact-1' }, text: "home work about experience hey, i'm mukul a design leader gamifying self-service to reduce support volume cibc projects", keys: ['#contact-1'] };
const cibc = { url: 'https://mukultrikha.framer.website/work/gamified-self-service-driving-adoption-and-efficiency', title: 'Design with Hueman', h1: "Hey, I'm Mukul", keyElement: { selector: '#contact-1', label: 'contact-1' }, text: "home work about experience hey, i'm mukul a design leader", keys: ['#contact-1'] };
const stored = [{ type: 'url_contains', value: '/work/gamified-self-service-driving-adoption-and-efficiency' }, { type: 'text_contains', text: "Hey, I'm Mukul" }, { type: 'visible', selector: '#contact-1' }];
check('the three conditions saved for the Contact flow: only the address was false before the click (the other two were already true)', stored.map((a) => J.holds(a, home)).join() === 'false,true,true' && stored.every((a) => J.holds(a, cibc) === true));
const fresh = J.suggestSuccess(cibc, home);
check('suggested from that click now: the address only; the shared heading and #contact-1 are not offered', fresh.length === 1 && fresh[0].type === 'url_contains' && fresh[0].value.endsWith('adoption-and-efficiency'), JSON.stringify(fresh));
check('every suggested condition is false before the click and true after it', fresh.every((a) => J.holds(a, home) === false && J.holds(a, cibc) === true));
const withNew = J.suggestSuccess({ ...cibc, h1: 'Results and learnings', title: 'CIBC case study', text: 'results and learnings cibc case study', keys: ['#contact-1', '#results'], keyElement: { selector: '#results', label: 'results' } }, home);
check('what really is new is suggested: the new address, the new heading, the new element (the title as a fourth is dropped)', withNew.map((a) => a.type).join() === 'url_contains,text_contains,visible', JSON.stringify(withNew));
check('…and each of those is also false before and true after', withNew.every((a) => J.holds(a, home) !== true));

// ---- a single-page app that changes the address 500 ms after the click ----
const VIEWS = { '/': '<section id="work"><h2>Projects</h2><a data-spa href="./work/cibc"><h3>Gamifying Self-Service to Reduce Support Volume</h3><p>CIBC</p></a> <a data-spa href="/contact">Contact</a> <button type="button" id="stay">Stay here</button></section>',
  '/work/cibc': '<h2>CIBC case study</h2><p>How self-service was gamified.</p>', '/contact': '<h2>Say hello</h2><p>Write to us.</p>' };
const shell = (path) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Design with Hueman</title></head><body><header><h1>Hey, I'm Mukul</h1></header><main id="app">${VIEWS[path] ?? VIEWS['/']}</main><footer><section id="contact-1">Get in touch</section></footer>
<script>const VIEWS=${JSON.stringify(VIEWS)};document.addEventListener('click',(e)=>{const a=e.target.closest('a[data-spa]');if(!a)return;e.preventDefault();const p=new URL(a.getAttribute('href'),location.href).pathname;setTimeout(()=>{history.pushState({},'',p);document.getElementById('app').innerHTML=VIEWS[p]||'';},500);});</script></body></html>`;
const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(shell(new URL(req.url, 'http://x').pathname)); }); await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const START = `http://127.0.0.1:${PORT}/`;
try {
  const d = await discover(START); const card = d.journeys.find((j) => j.finalUrl.endsWith('/work/cibc')); const contact = d.journeys.find((j) => j.finalUrl.endsWith('/contact'));
  check('discovery follows a link whose address changes half a second after the click', !!card && !!contact, JSON.stringify(d.journeys.map((j) => j.finalUrl)));
  check('the card journey is named for the card and is not "Contact"', card?.purpose === 'other' && card.title === 'Gamifying Self-Service to Reduce Support Volume CIBC', `${card?.purpose} / ${card?.title}`);
  check('the short “Contact” link is still a Contact journey', contact?.purpose === 'contact' && contact.title === 'Contact');
  const exp = card.steps.at(-1).expect;
  check('its suggested success is the address alone: no site-wide heading, no #contact-1', exp.length === 1 && exp[0].type === 'url_contains' && exp[0].value === '/work/cibc', JSON.stringify(exp));
  check('the observed steps do not claim the shared heading as the landing', !card.observed.at(-1).includes("Hey, I'm Mukul"), card.observed.at(-1));

  const flow = (id, steps) => { const r = parseFlow({ id, name: id, startUrl: START, steps }); if (!r.ok) throw new Error(r.error); return r.flow; };
  const click = flow('card', card.steps.map((s) => ({ ...s })));
  const ok = await runFlow(click);
  check('the saved journey passes when replayed, although the address changes after the click (the assertion waits for it)', ok.status === 'passed', JSON.stringify(ok.steps.map((s) => [s.stepId, s.status, s.error])));
  const raced = await runFlow(click, { assertWaitMs: 0 });
  const rs = raced.steps.find((s) => s.stepId === card.steps[0].id);
  check('without that wait it reproduces the saved flow’s failure: the check saw the home address, not the page the click was about to open', raced.status === 'failed' && /url contains was not true/.test(rs.error) && rs.error.includes(START), rs?.error);
  const control = await runFlow(flow('control', [{ id: 'stay', action: 'click', selector: '#stay', expect: exp }]));
  check('negative control: the suggested conditions FAIL when the click did not go to the destination', control.status === 'failed' && control.steps.find((s) => s.stepId === 'stay').status === 'failed');
  const old = [{ type: 'text_contains', text: "Hey, I'm Mukul" }, { type: 'visible', selector: '#contact-1' }];
  const vacuous = await runFlow(flow('vacuous', [{ id: 'stay', action: 'click', selector: '#stay', expect: old }]));
  check('and the two old suggestions PASS without going anywhere, which is why they were never evidence', vacuous.status === 'passed');
  const never = await runFlow(flow('never', [{ id: 'stay', action: 'click', selector: '#stay', expect: [{ type: 'url_contains', value: '/nowhere' }] }]));
  check('a condition that never becomes true still fails, after the short wait', never.status === 'failed' && never.steps.find((s) => s.stepId === 'stay').ms < 6000);
} finally { server.close(); }
console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
