// Job applications: where you applied, what you sent, who answered, and a check before you apply to the same place again.
// Used by the phone view and the laptop view (after agents.js, whose small helpers it shares). Code only: the list itself
// comes from your private planner (state/next.md, "Jobs"), and what you add goes to its inbox like everything else.
(function (root) {
  'use strict';
  const A = root.PlannerAgents || (typeof require === 'function' ? require('./agents.js') : null);
  const { one, el, button, buttons, fold, style, when, keep, sentText, put, drafts } = A;
  const STATUS = { waiting: 'Waiting', 'no answer': 'No answer', replied: 'They replied', interview: 'Interview', offer: 'Offer', hired: 'Hired', no: 'They said no', withdrew: 'You withdrew' };
  const KINDS = ['chain', 'franchise', 'local', 'school', 'online', 'other'];

  // ---------- what a tap sends ----------
  /** The form → one planner line. Only what you filled in goes along; an empty day means you don't remember it. */
  function appliedLine(f, today) {
    const opt = (k, v) => (one(v) ? ` | ${k} ${one(v)}` : '');
    return `applied: ${one(f.company)}${opt('job', f.job)}${opt('via', f.via)}${!f.on ? ' | on unknown' : f.on !== today ? ` | on ${f.on}` : ''}${opt('sent', f.sent)}${opt('kind', f.kind)}${opt('where', f.where)}`;
  }
  const heardLine = (j, text, status) => `job: ${j.id}${one(text) ? ` | heard ${one(text)}` : ''}${status ? ` | status ${status}` : ''}`;
  const howLine = (j, text) => `job: ${j.id} | how ${one(text)}`;

  // ---------- finding ----------
  const key = (s) => root.PlannerSpeech.companyKey(s);
  /** Applications to this place: its name, or a name that starts the same way. */
  function toPlace(list, name) { const k = key(name); return k ? list.filter((j) => { const c = key(j.company); return c === k || c.startsWith(k + ' ') || k.startsWith(c + ' '); }) : []; }
  /** Anything that matches what's typed, anywhere in the application. */
  function search(list, text) {
    const w = String(text || '').toLowerCase().split(/\s+/).filter(Boolean);
    return w.length ? list.filter((j) => { const all = [j.company, j.job, j.via, j.kind, j.where, STATUS[j.status] || j.status].join(' ').toLowerCase(); return w.every((x) => all.includes(x)); }) : list;
  }
  const before = (list, name) => { const hits = toPlace(list, name); return hits.length ? root.PlannerSpeech.jobsAnswer({ list: hits }, name).replace(/^Yes\. /, 'You applied here before: ') : ''; };
  /** Just saved here and not in the planner's list yet. */
  let added = [];
  const waiting = (list, made) => { added = added.filter((a) => a.made === made && !list.some((j) => key(j.company) === key(a.company) && (!a.job || !j.job || key(j.job) === key(a.job)) && (!a.on || j.applied === a.on))); return added; };

  const CSS = `
  .jb-sum { font: 17px/1.4 var(--sans, var(--body)); margin: 0; color: var(--ink); } .jb-kinds { margin: 4px 0 0; font: 14px/1.5 var(--sans, var(--body)); color: var(--dim); }
  .jb-list { margin-top: 10px; }
  .pl dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 14px; margin: 0; font: 14px/1.45 var(--sans, var(--body)); } .pl dt { color: var(--dim); } .pl dd { margin: 0; color: var(--ink); }
  .jb-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 12px; margin-top: 10px; }
  .pl .jb-form label { display: block; margin: 0; } .jb-form label > span { display: block; margin-bottom: 4px; font: 13px/1.4 var(--sans, var(--body)); letter-spacing: 0; text-transform: none; color: var(--dim); }
  .jb-warn { margin: 12px 0 0; padding: 10px 12px; border: 1px solid var(--acc); border-radius: 8px; font: 15px/1.45 var(--sans, var(--body)); color: var(--ink); }`;
  function css() { style(); if (document.getElementById('jbStyle')) return; const s = document.createElement('style'); s.id = 'jbStyle'; s.textContent = CSS; document.head.appendChild(s); }

  /** ctx: { jobs, today, made, send, redraw, query? } */
  function draw(box, ctx) {
    css();
    const list = ctx.jobs?.list || [];
    if (ctx.query != null) { drafts['jobs find'] = ctx.query; sentText(); }
    put(box, () => {
      const p = el('div', 'pl');
      if (list.length) {
        p.append(el('p', 'jb-sum', ctx.jobs.summary));
        const kinds = ctx.jobs.kinds || [];
        if (kinds.length > 1 || (kinds[0] && !/^kind not noted/.test(kinds[0]))) for (const k of kinds) p.append(el('p', 'jb-kinds', k));
      } else p.append(el('p', 'pl-about', 'No applications saved yet. Add one here, or say “I applied to Publix for cashier on Indeed”.'));
      const items = el('div', 'jb-list');
      for (const a of [...waiting(list, ctx.made)].reverse()) { const r = el('div', 'pl-new'); r.append(el('span', 'pl-name', a.company + (a.job ? ` · ${a.job}` : '')), el('span', 'pl-tag', 'Just saved')); items.append(r); }
      if (list.length) {
        // ---- have I applied here before? ----
        const q = keep(el('input', ''), 'jobs find'), a = el('p', 'pl-about', ''), rows = el('div', ''); q.type = 'search'; q.placeholder = 'Have I applied here before?'; q.setAttribute('aria-label', 'Have I applied here before? Search your applications'); q.autocomplete = 'off'; q.style.marginTop = '14px'; a.setAttribute('role', 'status');
        const show = () => {
          const t = q.value.trim(), hits = search(list, t), open = new Set([...rows.querySelectorAll('details[open]')].map((d) => d.dataset.fold));
          a.textContent = t && !hits.length ? root.PlannerSpeech.jobsAnswer(ctx.jobs, t) : '';
          rows.replaceChildren(...hits.map((j) => item(j, ctx, open.has(j.id) || (hits.length === 1 && !!t))));
        };
        q.addEventListener('input', show); show(); items.append(rows); p.append(q, a);
      }
      p.append(items, el('h3', '', 'Add an application'), form(ctx, list));
      return [p];
    }, ctx.redraw);
  }
  function item(j, ctx, open) {
    const dl = el('dl', '');
    for (const [k, v] of [['Sent', j.sent], ['Kind', j.kind], ['Where', j.where], ['How they hire', j.how], ...j.log.map((l) => [when(l.date, ctx.today()).replace(/^./, (c) => c.toUpperCase()), l.text])]) if (v) dl.append(el('dt', '', k), el('dd', '', v));
    // one box to write in: what they said, or (after "How they hire") how this place works
    const k = `said ${j.id}`, t = keep(el('input', ''), k), row = el('div', 'pl-row'); let how = false;
    t.type = 'text'; t.autocomplete = 'off';
    const label = () => { const x = how ? 'How do they hire? Tests, interviews, how long it takes' : 'What did they say?'; t.placeholder = x; t.setAttribute('aria-label', `${j.company}: ${x}`); }; label();
    const go = (lines, text) => { t.value = ''; sentText(k); ctx.send(lines, text); };
    const save = () => { if (!one(t.value)) return t.focus(); go([how ? howLine(j, t.value) : heardLine(j, t.value)], `${j.company}: ${one(t.value)}`); };
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    row.append(t, button('Save', 'primary', save));
    const more = buttons(...[['Interview', 'interview'], ['Job offer', 'offer'], ['They said no', 'no']].map(([text, st]) => j.status !== st && button(text, '', () => go([heardLine(j, how ? '' : t.value, st)], `${j.company}: ${text.toLowerCase()}`))),
      button('How they hire', 'pl-quiet', (e) => { how = true; label(); t.value = t.value || j.how || ''; t.focus(); e.target.remove(); }),
      button('Remove', 'pl-quiet', () => { if (root.confirm(`Remove the application to ${j.company}? Only for one added by mistake.`)) go([`job: ${j.id} | remove`], `${j.company} removed`); }));
    const d = fold(j.id, j.company + (j.job ? ` · ${j.job}` : ''), [j.applied ? `applied ${when(j.applied, ctx.today())}` : 'day not noted', j.via].filter(Boolean).join(' · '),
      STATUS[j.status] || j.status, /^(?:interview|offer|hired|replied)$/.test(j.status) ? 'good' : /^(?:no|no answer)$/.test(j.status) ? 'bad' : '', [dl.children.length && dl, row, more]);
    d.open = open;
    return d;
  }
  function form(ctx, list) {
    const w = el('div', ''), f = el('div', 'jb-form'), box = {};
    const field = (k, label, type, extra = {}) => {
      const l = el('label', ''), i = el(type === 'select' ? 'select' : 'input', ''); if (type !== 'select') { i.type = type; i.autocomplete = 'off'; }
      l.append(el('span', '', label));
      if (type === 'select') for (const [v, t] of extra.options) { const o = el('option', '', t); o.value = v; i.append(o); }
      if (extra.suggest) { const dl = el('datalist', ''); dl.id = `jb-${k}`; for (const v of extra.suggest) { const o = el('option', ''); o.value = v; dl.append(o); } i.setAttribute('list', dl.id); l.append(dl); }
      if (extra.max) i.max = extra.max;
      keep(i, `job ${k}`, extra.value || ''); l.append(i); f.append(l); box[k] = i;
    };
    const used = (k) => [...new Set(list.map((j) => j[k]).filter(Boolean))], plus = (base, k) => [...new Set([...base, ...used(k)])];
    field('company', 'Company', 'text', { suggest: used('company') });
    field('job', 'Job', 'text', { suggest: used('job') });
    field('via', 'Where you applied', 'text', { suggest: plus(['Indeed', 'their website', 'in person', 'Handshake', 'LinkedIn'], 'via') });
    field('on', 'Day (empty if you don’t remember)', 'date', { value: ctx.today(), max: ctx.today() });
    field('sent', 'What you sent', 'text', { suggest: plus(['résumé', 'résumé and cover letter', 'application form only'], 'sent') });
    field('kind', 'Kind of place', 'select', { options: [['', 'not sure'], ...KINDS.map((k) => [k, k])] });
    const warn = el('p', 'jb-warn hidden', ''); warn.setAttribute('role', 'status');
    const save = button('Save the application', 'primary', () => {
      const v = Object.fromEntries(Object.entries(box).map(([k, i]) => [k, i.value]));
      if (!one(v.company)) return box.company.focus();
      added.push({ company: one(v.company), job: one(v.job), on: v.on, made: ctx.made });
      // the next one is often from the same place on the same day, so "where" and the day stay
      sentText('job company', 'job job', 'job sent', 'job kind');
      ctx.send([appliedLine(v, ctx.today())], `application to ${one(v.company)}`); ctx.redraw();
    });
    const check = () => { const t = one(box.company.value).length > 1 ? before(list, box.company.value) : ''; warn.textContent = t; warn.classList.toggle('hidden', !t); save.textContent = t ? 'Save it anyway' : 'Save the application'; };
    box.company.addEventListener('input', check); check();
    w.append(f, warn, buttons(save));
    return w;
  }

  const api = { draw, appliedLine, heardLine, howLine, search, toPlace, before, STATUS };
  root.PlannerJobs = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
