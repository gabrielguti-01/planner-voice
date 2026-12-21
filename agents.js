// Your agents (Claude Duet, Dot, Codex, Claude Code, Gemini): their questions and news, your answers, who has which step.
// Used by the phone view and the laptop view. This file holds code only: the messages come from your private planner
// (state/next.md, "Messages"), and what you send goes to its inbox like everything else.
(function (root) {
  'use strict';
  const AGENTS = ['Claude Duet', 'Dot', 'Codex', 'Claude Code', 'Gemini'];
  /** One line of text: "|" splits a planner line, so it becomes "/". */
  const one = (s) => String(s ?? '').replace(/\s*\|\s*/g, ' / ').replace(/\s+/g, ' ').trim();

  // ---------- what a tap sends ----------
  const lines = {
    answer: (m, text) => [`answer: ${m.id} | ${one(text)}`],
    got: (ms) => [`got: ${[].concat(ms).map((m) => m.id).join(', ')}`],
    to: (who, text, about) => [`to: ${one(who)} | ${one(text)}${about ? ` | about ${about}` : ''}`],
    ask: (m) => (m.steps || [m]).flatMap((s) => s.who.split(' + ').map((w) => `to: ${w} | How is this going? Write what's done and what's left. | about ${s.about}`)),
    mine: (m) => [`started: ${m.about} | by me`],
    // a step it called finished, opened again with what's missing
    back: (m, text) => [`undo: ${m.about}`, `to: ${m.who} | Not done yet: ${one(text)} | about ${m.about}`, `got: ${m.id}`],
  };

  // ---------- which buttons fit ----------
  /** 'yesno' ("Should I…?"), 'suggest' (it offers an answer to something else), or 'open' (only you can say). */
  function answerKind(text) {
    const q = (String(text).match(/[^.?!]*\?/g) || []).map((x) => x.trim());
    const yes = q.length === 1 && /^(?:ok(?:ay)?|is|are|was|can|could|do|does|did|may|should|shall|would|will|want|has|have|ready|all right|and (?:is|should|can))\b/i.test(q[0]) && !/\bor\b/i.test(q[0]);
    return yes ? 'yesno' : /\b(?:i'?d|i would|i suggest|i recommend|my pick|suggested)\b/i.test(text) ? 'suggest' : 'open';
  }
  const finished = (m) => m.kind === 'update' && /^Finished: /.test(m.text) && !!m.about && m.who !== 'Planner';

  // ---------- grouping ----------
  const KEY = 'planner.talk.sent';
  let session = null; try { session = root.sessionStorage || null; } catch {}
  const readSent = () => { try { return JSON.parse(session.getItem(KEY)) || {}; } catch { return {}; } };
  let sentNow = {};
  /** What you've just dealt with stays off the screen until the planner has caught up. */
  function mark(ms, made, now = Date.now()) {
    const s = { ...readSent(), ...sentNow };
    for (const k of Object.keys(s)) if (now - s[k].at > 864e5) delete s[k];
    for (const m of [].concat(ms).flatMap((x) => x.steps || x)) s[`${m.kind} ${m.id}`] = { made, at: now };
    sentNow = s; try { session.setItem(KEY, JSON.stringify(s)); } catch {}
  }
  function dealtWith(m, made) { const r = sentNow[`${m.kind} ${m.id}`] || readSent()[`${m.kind} ${m.id}`]; return !!r && (r.made === made || Date.now() - r.at < 90e3); }
  function groups(messages, made) {
    const list = (messages || []).filter((m) => !dealtWith(m, made)), of = (...k) => list.filter((m) => k.includes(m.kind));
    const quiet = of('quiet'), byWho = [...new Set(quiet.map((m) => m.who))].map((who) => { const steps = quiet.filter((m) => m.who === who); return steps.length === 1 ? steps[0] : { ...steps[0], id: `${who} quiet`, what: `${steps.length} steps`, about: '', steps }; });
    return { ask: [...of('question'), ...byWho], news: of('update'), sent: of('sent', 'answered'), working: of('working') };
  }
  const clock = (h, m) => `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  /** "today at 10:05 AM", "yesterday", "Dec 18" (planner time: "YYYY-MM-DD HH:MM" or a day) */
  function when(at, today) {
    const [d, t] = String(at || '').split(' ');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
    const days = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(d + 'T00:00:00Z')) / 864e5);
    if (days === 0) return `today${t ? ` at ${clock(...t.split(':').map(Number))}` : ''}`;
    if (days === 1) return 'yesterday';
    return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(d.slice(0, 4) !== String(today).slice(0, 4) ? { year: 'numeric' } : {}) });
  }
  const names = (ms) => { const n = [...new Set(ms.map((m) => m.who))]; return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`; };
  /** One sentence for the voice: what's waiting, or that nothing is. */
  function said(messages, made) {
    const g = groups(messages, made), q = g.ask.filter((m) => m.kind === 'question'), quiet = g.ask.filter((m) => m.kind === 'quiet'), bits = [];
    if (q.length) bits.push(`${q[0].who} asks: ${q[0].text}${q.length > 1 ? ` And ${q.length - 1} more question${q.length > 2 ? 's' : ''}.` : ''}`);
    if (g.news.length) bits.push(g.news.length === 1 ? `News from ${g.news[0].who}: ${g.news[0].text}` : `${g.news.length} updates from ${names(g.news)}. The latest: ${g.news[0].text}`);
    for (const m of quiet) bits.push(`No news from ${m.who} about ${m.steps ? m.what : `“${m.what}”`}.`);
    if (!bits.length) bits.push(g.working.length ? `Nothing new. ${names(g.working)} ${new Set(g.working.map((m) => m.who)).size === 1 ? 'is' : 'are'} working on ${g.working.length} step${g.working.length === 1 ? '' : 's'}.` : 'Nothing new from your agents.');
    return bits.join(' ');
  }
  /** The one line for the phone's main screen: who waits for you, or who has news. Null when there's nothing. */
  function topLine(messages, made) {
    const g = groups(messages, made), m = g.ask[0], more = g.ask.length > 1 ? ` (1 of ${g.ask.length})` : '';
    if (m) return m.kind === 'quiet' ? { text: `No news from ${m.who}${more}: ${m.what}`, button: 'Open' } : { text: `${m.who} asks${more}: ${m.text}`, button: 'Answer' };
    if (g.news.length) return { text: g.news.length === 1 ? `News from ${g.news[0].who}` : `${g.news.length} updates from ${names(g.news)}`, button: 'Read' };
    return null;
  }

  // ---------- pop-ups (the laptop page, while it's open) ----------
  /**
   * What to pop up now: a question or a quiet step you haven't been shown, and anything with a time in the next 10
   * minutes. `seen` remembers what was shown (it is changed); minutes: the clock now, counted from midnight.
   */
  function popups({ messages, events, today, minutes }, seen) {
    const out = [], fresh = (k) => { if (seen[k]) return false; seen[k] = today; return true; };
    for (const k of Object.keys(seen)) if (Date.parse(today) - Date.parse(seen[k]) > 30 * 864e5) delete seen[k];
    const ask = (messages || []).filter((m) => (m.kind === 'question' || m.kind === 'quiet') && fresh(`${m.kind} ${m.id}${m.kind === 'quiet' ? ` ${m.at}` : ''}`));
    if (ask.length > 2) out.push({ title: `${ask.length} things from your agents`, body: ask.map((m) => (m.kind === 'quiet' ? `No news: ${m.what}` : `${m.who}: ${m.text}`)).join('\n'), tag: 'agents', view: 'agents' });
    else for (const m of ask) out.push({ title: m.kind === 'quiet' ? `No news from ${m.who}` : `${m.who} asks`, body: m.kind === 'quiet' ? `${m.what}: ${m.text}` : m.text, tag: `${m.kind} ${m.id}`, view: 'agents' });
    for (const e of events || []) {
      const m = String(e).match(/^(\d{1,2}):(\d{2})(?:-\d{1,2}:\d{2})? (.+)$/); if (!m) continue;
      const left = +m[1] * 60 + +m[2] - minutes;
      if (left <= 10 && left >= -5 && fresh(`event ${today} ${e}`)) out.push({ title: left > 0 ? `In ${left} minute${left === 1 ? '' : 's'}: ${m[3]}` : `Now: ${m[3]}`, body: `At ${clock(+m[1], +m[2])}`, tag: `event ${e}`, view: 'home' });
    }
    return out;
  }

  // ---------- what you're typing survives a refresh ----------
  const drafts = {}; let typedAt = 0;
  /** A box you type in: its text is kept under a name (k), so redrawing the page never loses it. */
  function keep(i, k, start = '') { i.dataset.k = k; i.value = drafts[k] ?? start; i.addEventListener('input', () => { drafts[k] = i.value; typedAt = Date.now(); }); return i; }
  /** After sending: forget what was typed there. */
  function sentText(...ks) { for (const k of ks) delete drafts[k]; typedAt = 0; }
  /** Draws the box again, unless you're typing in it right now (then a little later); the cursor stays where it was. */
  function put(box, build, again) {
    const a = document.activeElement, k = a && box.contains(a) ? a.dataset?.k : null;
    clearTimeout(box._later);
    if (k && Date.now() - typedAt < 12e3) { box._later = setTimeout(again, 12e3); return; }
    const at = k ? [a.selectionStart, a.selectionEnd] : null, open = new Set([...box.querySelectorAll('details[data-fold][open]')].map((d) => d.dataset.fold));
    box.replaceChildren(...build());
    for (const d of box.querySelectorAll('details[data-fold]')) if (open.has(d.dataset.fold)) d.open = true;
    const i = k && [...box.querySelectorAll('[data-k]')].find((x) => x.dataset.k === k);
    if (i) { i.focus({ preventScroll: true }); try { if (at[0] != null) i.setSelectionRange(at[0], at[1]); } catch {} }
  }

  // ---------- drawing ----------
  const CSS = `
  .pl { --acc: var(--brass, var(--p)); --ln: var(--row, rgba(var(--p-rgb), .22)); --box: var(--btn-line, rgba(var(--p-rgb), .32)); overflow-wrap: anywhere; }
  .pl h3 { font: 500 20px/1.25 var(--serif, var(--display)); letter-spacing: 0; text-transform: none; color: var(--ink); margin: 26px 0 2px; }
  .pl h3:first-child { margin-top: 0; }
  .pl-item { padding: 12px 0; border-bottom: 1px solid var(--ln); }
  .pl-item:last-child { border-bottom: none; }
  .pl-big { padding: 0; border-bottom: none; }
  .pl-top { display: flex; justify-content: space-between; gap: 12px; font: 13px/1.4 var(--sans, var(--body)); color: var(--dim); }
  .pl-top b { color: var(--acc); font-weight: 600; }
  .pl-text { margin: 4px 0 0; font: 16px/1.45 var(--sans, var(--body)); color: var(--ink); white-space: pre-line; }
  .pl-big .pl-text { font-size: 19px; }
  .pl-about { margin: 4px 0 0; font: 13px/1.45 var(--sans, var(--body)); color: var(--dim); }
  .pl-about a { color: var(--acc); }
  .pl-steps { margin: 4px 0 0; padding-left: 14px; border-left: 2px solid var(--ln); } .pl-steps p { margin: 4px 0; font: 15px/1.45 var(--sans, var(--body)); color: var(--ink); }
  .pl-btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .pl .pl-btns button, .pl .pl-row button { flex: 0 0 auto; min-height: 44px; padding: 10px 16px; }
  .pl .pl-quiet { background: none !important; border-color: transparent !important; box-shadow: none !important; color: var(--dim); }
  .pl .pl-quiet:hover { color: var(--ink); }
  .pl .pl-btns > .pl-quiet:first-child { margin-left: -16px; }
  .pl textarea, .pl input[type=date], .pl input[type=text], .pl input[type=search], .pl select { width: 100%; box-sizing: border-box; font: 16px/1.4 var(--sans, var(--body)); color: var(--ink); background: var(--side, rgba(0, 0, 0, .45)); border: 1px solid var(--box); border-radius: 8px; padding: 10px 12px; min-height: 44px; }
  .pl textarea { display: block; resize: vertical; margin-top: 12px; }
  .pl input[type=date] { color-scheme: dark; }
  .pl select option { color: #111; background: #fff; }
  .pl-row { display: flex; gap: 8px; align-items: stretch; margin-top: 10px; flex-wrap: wrap; }
  .pl .pl-row select { flex: 0 1 170px; width: auto; } .pl .pl-row input { flex: 1 1 200px; width: auto; min-width: 0; }
  .pl details.pl-fold, .pl .pl-new { border-top: 1px solid var(--ln); padding: 0; margin: 0; }
  .pl details.pl-fold:first-of-type { border-top: none; }
  .pl details.pl-fold > summary, .pl .pl-new { display: flex; align-items: center; gap: 12px; padding: 12px 0; margin: 0; list-style: none; }
  .pl details.pl-fold > summary { cursor: pointer; } .pl details.pl-fold > summary::-webkit-details-marker { display: none; } .pl details.pl-fold > summary::before { content: none !important; }
  .pl details.pl-fold > summary::after { content: "+"; flex: 0 0 12px; text-align: center; font: 400 18px/1 var(--sans, var(--mono)); color: var(--acc); } .pl details.pl-fold[open] > summary::after { content: "–"; }
  .pl-name { flex: 1 1 auto; min-width: 0; font: 16px/1.4 var(--sans, var(--body)); letter-spacing: 0; text-transform: none; text-shadow: none; color: var(--ink); }
  .pl-name small { display: block; font-size: 13px; color: var(--dim); margin-top: 2px; }
  .pl-tag { flex: 0 0 auto; font: 13px/1.4 var(--sans, var(--body)); letter-spacing: 0; text-transform: none; text-shadow: none; padding: 3px 10px; border: 1px solid currentColor; border-radius: 999px; color: var(--dim); white-space: nowrap; }
  .pl-tag.good { color: var(--moss, #7fd1a0); } .pl-tag.bad { color: var(--coral, var(--bad)); }
  .pl-inside { padding: 0 0 16px; } .pl-inside > .pl-btns:first-child { margin-top: 0; }
  .pl .hidden { display: none; }`;
  function style() {
    if (document.getElementById('plStyle')) return;
    const s = document.createElement('style'); s.id = 'plStyle'; s.textContent = CSS; document.head.appendChild(s);
  }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const button = (text, kind, go) => { const b = el('button', `btn small${kind ? ` ${kind}` : ''}`, text); b.type = 'button'; b.onclick = go; return b; };
  const buttons = (...b) => { const d = el('div', 'pl-btns'); d.append(...b.filter(Boolean)); return d; };
  /** A row that opens: a title with a small line under it, a tag on the right, and what's inside. Redrawing keeps it open. */
  function fold(k, title, small, tag, look, inside) {
    const d = el('details', 'pl-fold'), s = el('summary', ''), n = el('span', 'pl-name', title), m = el('div', 'pl-inside');
    d.dataset.fold = k; if (small) n.append(el('small', '', small)); s.append(n); if (tag) s.append(el('span', `pl-tag${look ? ` ${look}` : ''}`, tag));
    m.append(...inside.filter(Boolean)); d.append(s, m);
    return d;
  }
  const short = (t, max = 90) => (t.length > max ? `${t.slice(0, max).replace(/[\s,;:]+\S*$/, '')}…` : t);
  const head = (who, right) => { const t = el('div', 'pl-top'); t.append(el('b', '', who), el('span', '', right)); return t; };

  /** Sends, takes the item off the screen at once, and draws again. */
  const goer = (m, ctx) => (ls, text, ...ks) => { mark(m, ctx.made); sentText(...ks); ctx.send(ls, text); ctx.redraw(); };
  function aboutLine(m) {
    if (!m.what && !m.about && !m.link) return null;
    const p = el('p', 'pl-about', m.what || m.about ? `About: ${short(m.what || m.about)}` : '');
    if (m.link) { const a = el('a', '', 'Open the link'); a.href = m.link; a.target = '_blank'; a.rel = 'noopener noreferrer'; if (p.textContent) p.append(' · '); p.append(a); }
    return p;
  }
  /** A box to write in, folded behind a button until it's needed (open if you had started writing). */
  function writer(k, label, send, done, other) {
    const w = el('div', ''), t = keep(el('textarea', ''), k); t.rows = 2; t.setAttribute('aria-label', label); t.placeholder = label;
    w.append(t, buttons(button(send, 'primary', () => { if (one(t.value)) done(t.value); else t.focus(); }), other));
    w.classList.toggle('hidden', !one(t.value));
    return w;
  }
  const opener = (text, kind, w) => { const b = button(text, kind, () => { w.classList.remove('hidden'); b.remove(); w.querySelector('textarea').focus(); }); return w.classList.contains('hidden') ? b : null; };

  /** One question or quiet step, with the ways to deal with it. */
  function askItem(m, ctx, big, count) {
    const d = el('div', `pl-item${big ? ' pl-big' : ''}`), go = goer(m, ctx), told = `your answer to ${m.who}`;
    if (m.kind === 'quiet') {
      d.append(head(`No news from ${m.who}`, count || (m.steps ? '' : `last news ${when(m.at, ctx.today())}`)));
      if (m.steps) { d.append(el('p', 'pl-text', 'No word for 2 days or more about:')); const ul = el('div', 'pl-steps'); for (const s of m.steps) ul.append(el('p', '', s.what)); d.append(ul); } else d.append(el('p', 'pl-text', `${m.what}: ${m.text}.`));
      d.append(buttons(button(m.steps ? "Ask how they're going" : "Ask how it's going", 'primary', () => go(lines.ask(m), `asked ${m.who} how it's going`)), !m.steps && button("I'll do it myself", '', () => go(lines.mine(m), `“${m.what}” is yours again`))));
      return d;
    }
    d.append(head(`${m.who} asks`, count || when(m.at, ctx.today())), el('p', 'pl-text', m.text)); const a = aboutLine(m); if (a) d.append(a);
    const kind = answerKind(m.text), k = `answer ${m.id}`, say = (t) => go(lines.answer(m, t), told, k), skip = button('Not needed', 'pl-quiet', () => go(lines.got(m), 'question closed', k)), w = writer(k, `Your answer to ${m.who}`, 'Send the answer', say, kind === 'open' && skip);
    if (kind === 'open') { w.classList.remove('hidden'); d.append(w); return d; }
    const b = buttons(kind === 'yesno' && button('Yes', 'primary', () => say('Yes')), kind === 'yesno' && button('No', '', () => say('No')),
      kind === 'suggest' && button('Do what you suggest', 'primary', () => say('Yes, do what you suggest')), opener('Write an answer', '', w), skip);
    d.append(b, w);
    return d;
  }

  /** The card on the laptop's first page: one question at a time, then a line about news. Hidden when there's nothing. */
  function drawTop(box, ctx) {
    style();
    const g = groups(ctx.messages, ctx.made);
    box.classList.toggle('hidden', !g.ask.length && !g.news.length);
    put(box, () => {
      const p = el('div', 'pl');
      if (g.ask.length) p.append(askItem(g.ask[0], ctx, true, g.ask.length > 1 ? `1 of ${g.ask.length}` : ''));
      if (g.news.length) { const r = buttons(button(`Read ${g.news.length === 1 ? 'the news' : `${g.news.length} updates`} from ${names(g.news)}`, g.ask.length ? 'pl-quiet' : '', ctx.open)); if (!g.ask.length) r.style.marginTop = '0'; p.append(r); }
      return [p];
    }, ctx.redraw);
  }

  let replyTo = null; // a "Reply" you started: which message the next thing you tell an agent is about
  /** Everything: questions, news, who has what, what still waits for an agent, and a box to tell one something. */
  function draw(box, ctx) {
    style();
    put(box, () => {
      const g = groups(ctx.messages, ctx.made), p = el('div', 'pl'), h = (t) => p.append(el('h3', '', t)), day = (m) => when(m.at, ctx.today());
      if (g.ask.length) { h('Waiting for you'); for (const m of g.ask) p.append(askItem(m, ctx, false)); }
      if (g.news.length) {
        h('News');
        for (const m of g.news) {
          const d = el('div', 'pl-item'), go = goer(m, ctx), a = aboutLine(m); d.append(head(m.who, day(m)), el('p', 'pl-text', m.text)); if (a && !finished(m)) d.append(a);
          const k = `back ${m.id}`, w = finished(m) ? writer(k, "What's missing?", `Send it back to ${m.who}`, (t) => go(lines.back(m, t), `sent back to ${m.who}`, k)) : null;
          d.append(buttons(button('Got it', '', () => go(lines.got(m), 'read', k)), w && opener("It's not done", 'pl-quiet', w),
            m.who !== 'Planner' && button('Reply', 'pl-quiet', () => { replyTo = m; drafts['tell who'] = m.who; ctx.redraw(); [...box.querySelectorAll('[data-k]')].find((x) => x.dataset.k === 'tell')?.focus(); })));
          if (w) d.append(w);
          p.append(d);
        }
        if (g.news.length > 1) p.append(buttons(button('Got all of them', '', () => { mark(g.news, ctx.made); ctx.send(lines.got(g.news), 'all read'); ctx.redraw(); })));
      }
      if (g.working.length) {
        h('What they are working on');
        for (const m of g.working) p.append(fold(`with ${m.id}`, m.what, `${m.who} · last news ${day(m)}`, '', '', [buttons(button("Ask how it's going", '', () => ctx.send(lines.ask(m), `asked ${m.who} how it's going`)), button("I'll do it myself", 'pl-quiet', () => goer(m, ctx)(lines.mine(m), `“${m.what}” is yours again`)))]));
      }
      if (g.sent.length) {
        h('Not picked up yet');
        for (const m of g.sent) {
          const d = el('div', 'pl-item'), go = goer(m, ctx), a = m.answer ? el('p', 'pl-about', `It asked: ${m.text}`) : aboutLine(m); d.append(head(`To ${m.who}`, day(m)), el('p', 'pl-text', m.answer || m.text)); if (a) d.append(a);
          d.append(buttons(button('Take it back', 'pl-quiet', () => go(lines.got(m), 'taken back')))); p.append(d);
        }
      }
      if (!p.children.length) p.append(el('p', 'pl-about', 'Nothing here yet. Questions and news from your agents show up here, and you answer here.'));
      h('Tell an agent something');
      if (replyTo) { const m = replyTo, a = el('p', 'pl-about', `About: ${m.what || m.text} `), x = el('a', '', 'Not about this'); x.href = '#'; x.onclick = (e) => { e.preventDefault(); replyTo = null; typedAt = 0; ctx.redraw(); }; a.append(x); p.append(a); }
      const f = el('div', 'pl-row'), sel = el('select', ''), inp = el('input', '');
      for (const a of [...new Set([...AGENTS, ...(ctx.messages || []).map((m) => m.who)])].filter((a) => a && a !== 'Planner' && !a.includes(' + '))) { const o = el('option', '', a); o.value = a; sel.append(o); }
      keep(sel, 'tell who', AGENTS[0]); sel.setAttribute('aria-label', 'Which agent');
      inp.type = 'text'; inp.autocomplete = 'off'; inp.placeholder = 'Use the simple version'; inp.setAttribute('aria-label', 'What to tell it'); keep(inp, 'tell');
      const go = () => { if (!one(inp.value)) return inp.focus(); const who = sel.value, ls = lines.to(who, inp.value, replyTo?.about); replyTo = null; sentText('tell'); ctx.send(ls, `told ${who}`); ctx.redraw(); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      f.append(sel, inp, button('Send', 'primary', go)); p.append(f);
      return [p];
    }, ctx.redraw);
  }

  const api = { draw, drawTop, topLine, groups, lines, answerKind, finished, when, said, popups, one, mark, AGENTS, el, button, buttons, fold, style, keep, sentText, put, drafts };
  root.PlannerAgents = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
