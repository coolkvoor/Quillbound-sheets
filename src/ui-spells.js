/* Quillbound Sheets — the Spells tab: spell lists and the spell picker. Shares helpers and state with the other screen files through window.MPMBUI (ui-core.js). */
(() => {
  'use strict';
  const U = window.MPMBUI;
  const { $, el, state, LEVEL_NAMES } = U;
  const diced = (node) => { U.diceText(node); return node; };   // dice in a text roll when tapped (ui-dice.js)
  // from the other screen files (all loaded before anything runs)
  const send = (...a) => U.send(...a);
  const inlineMarkup = (...a) => U.inlineMarkup(...a);
  const toast = (...a) => U.toast(...a);
  const showNotice = (...a) => U.showNotice(...a);
  const goTo = (...a) => U.goTo(...a);

  // ---------------------------------------------------------------- spells
  // options: MPMB's choices per caster (spells.js options); sheet: the generated spell list.
  // Working out the options runs MPMB's whole spell dialog, so after an ordinary change (HP, a box, an item) the app
  // asks the worker for the spell key first and skips it when nothing that matters to spells changed.
  let spellTimer = 0, spellForce = false;
  function spellsSoon(force) { if (force) spellForce = true; clearTimeout(spellTimer); spellTimer = setTimeout(refreshSpells, 250); }
  async function refreshSpells(force) {
    if (!state.worker || $('#picker').open) return;
    force = force === true || spellForce || !state.spellOpts;
    spellForce = false;
    let sheet, opts = false;
    try {
      if (force || await state.worker.call('spellKey', {}) !== state.spellOpts.key) { state.spellOpts = await state.worker.call('spellOptions', {}); opts = true; }
      else if (!state.sheet || !state.sheet.pages) return;   // no spell list to look at either
      sheet = await state.worker.call('spellSheet', {});
    } catch (e) { return; }
    const same = !opts && JSON.stringify(sheet) === JSON.stringify(state.sheet);
    state.sheet = sheet;
    if (!same) { renderCasters(); renderSpellList(); }
    showSpells();
  }
  // The Spells section and its tab: hidden when the character has nothing to do with spells (no caster, no spells from a
  // feat or item, no slots, no spell sheet), or when the user hid it (Sheet → Pages, kept per character).
  function showSpells() {
    const o = state.spellOpts, s = state.sheet;
    if (!o) return;   // not worked out yet
    const needed = !!(o.casters.length || (s && s.pages) || state.anySlots);
    const show = needed && !state.hideSpells;
    $('#spells').hidden = !show;
    $('#tab-spells').hidden = !show;
    $('#spells-why').textContent = !needed ? 'Hidden: this character has no spells. It shows once the sheet gives them some.' : state.hideSpells ? 'Hidden by you.' : '';
    const b = $('#spells-toggle');
    b.hidden = !needed;
    b.textContent = state.hideSpells ? 'Show' : 'Hide';
  }
  // MPMB ends a spell's name with its marks: ® (or "(R)" without unicode) for a ritual, ◉ for a spell whose target must
  // be one you can see (reqLoS). The row shows them as labelled tags instead of tiny symbols.
  const SPELL_MARKS = [[/\s*(?:®|\(R\))/g, 'Ritual', 'Can be cast as a ritual'], [/\s*◉/g, 'Needs sight', 'The target must be one you can see']];
  function spellMarks(name) {
    const tags = [];
    let n = String(name);
    for (const [re, label, hint] of SPELL_MARKS) {
      const without = n.replace(re, '');
      if (without !== n) { n = without; tags.push(el('span', { cls: 'tag', text: label, title: hint })); }
    }
    return { name: n.trim(), tags };
  }
  const firstColTag = { atwill: 'At will', markedbox: 'Always prepared', oncelr: '1/long rest', oncesr: '1/short rest', onceday: '1/day', 'oncelr+markedbox': '1/long rest', 'oncesr+markedbox': '1/short rest', known: 'Known' };
  function renderCasters() {
    const box = $('#casters');
    const o = state.spellOpts;
    box.textContent = '';
    if (!o || !o.casters.length) { box.append(el('p', { cls: 'note', text: 'No spellcasting yet. Choose a class, species or feat that casts spells.' })); return; }
    const heads = (state.sheet && state.sheet.casters) || [];
    for (const c of o.casters) {
      const h = heads.filter((x) => x.key === c.key)[0];
      const figs = [];
      if (h) figs.push('DC ' + h.dc);
      if (c.cantrips) figs.push('Cantrips ' + c.cantrips.chosen.length + '/' + c.cantrips.count);
      if (c.spells) figs.push((c.spells.book ? 'Spellbook ' : 'Spells ') + c.spells.chosen.length + (c.spells.book ? '' : '/' + c.spells.count));
      // "Prepared spells only" uses the picks; the other lists have a prepared box per spell
      const ticked = ((state.sheet && state.sheet.rows) || []).filter((r) => r.caster === c.key && r.toggles === 'prepared' && r.on).length;
      if (c.prepared && c.prepared.count) figs.push('Prepared ' + (c.show && c.show.value === 3 ? c.prepared.chosen.length : ticked) + '/' + c.prepared.count);
      const btn = el('button', { cls: 'btn primary', type: 'button', text: 'Choose spells' });
      btn.addEventListener('click', () => openPicker(c.key));
      // the spell attack rolls when tapped (ui-dice.js)
      const atk = h ? el('button', { cls: 'roll', type: 'button', 'data-roll': 'd20', 'data-kind': 'spell', 'data-adv': 'Att Adv', 'data-what': (c.fullname || c.name) + ' · spell attack', 'aria-label': 'Roll a spell attack', text: /^[+-]/.test(h.attack) ? h.attack : '+' + h.attack }) : null;
      if (atk) U.markRoll(atk);
      const figBox = el('div', { cls: 'figs num' }, figs.map((t) => el('span', { text: t })));
      if (atk) figBox.insertBefore(el('span', {}, [document.createTextNode('Attack '), atk]), figBox.children[1] || null);
      box.append(el('div', { cls: 'caster' }, [el('b', { text: c.fullname || c.name }), figBox, btn]));
    }
  }
  function renderSpellList() {
    const s = state.sheet;
    const box = $('#spell-list');
    box.textContent = '';
    const rows = (s && s.rows) || [];
    $('#spell-actions').hidden = !(s && s.pages);
    const spellsN = rows.filter((r) => !r.parent).length;   // a spell's parts (Control Water: Flood…) aren't spells of their own
    $('#spell-count').textContent = spellsN ? spellsN + (spellsN === 1 ? ' spell' : ' spells') : 'None yet';
    if (!rows.length) { box.append(el('p', { cls: 'note', text: s && s.pages ? 'The spell list is empty.' : 'Tap Choose spells: the spells you prepare (and your cantrips) show here, with the sheet’s details.' })); return; }
    const heads = s.casters;
    const casterOrder = [];
    for (const r of rows) if (casterOrder.indexOf(r.caster) === -1) casterOrder.push(r.caster);
    for (const ck of casterOrder) {
      const h = heads.filter((x) => x.key === ck)[0];
      if (casterOrder.length > 1 || h) box.append(el('div', { cls: 'caster-head', text: h ? h.title : ck }));
      let level = null, ul = null, more = null;
      const placed = {};   // where each spell went (prepared or folded away): its parts go with it
      for (const r of rows.filter((x) => x.caster === ck)) {
        const sub = r.parent && placed[r.parent];   // a part of a spell already drawn: folded inside its line, whatever comes between
        if (!sub && (r.level !== level || !ul)) {
          level = r.level; box.append(el('div', { cls: 'spell-level', text: level === null ? 'Other' : LEVEL_NAMES[level] })); ul = el('ul', { cls: 'spells-ul' }); box.append(ul);
          // spells MPMB lists with an empty prepare box (a High Elf's Wizard cantrips to swap to, a whole class list)
          // fold away under the prepared ones; the fold stays open across redraws
          const key = ck + '|' + level;
          more = el('details', { cls: 'spell-more' }, [el('summary'), el('ul', { cls: 'spells-ul' })]);
          more.open = openFolds.has(key);
          more.addEventListener('toggle', () => { if (more.open) openFolds.add(key); else openFolds.delete(key); });
          box.append(more);
        }
        const into = r.toggles === 'prepared' && !r.on ? more.querySelector('ul') : ul;
        const marked = spellMarks(r.name);
        // the first column: prepared (checkbox) or used (once per rest), toggled by MPMB's own button
        let left = el('span');
        if (r.toggles && r.button) {
          left = el('button', { cls: 'dot sm', type: 'button', 'aria-pressed': r.on ? 'true' : 'false', 'aria-label': marked.name + (r.toggles === 'prepared' ? ' prepared' : ' used'), title: r.toggles === 'prepared' ? 'Prepared: tap to prepare or unprepare' : 'Used: tap when you use it' });
          left.addEventListener('click', async () => { const res = await send('tapSpellRow', { button: r.button }); if (res) { state.sheet = res.sheet; renderSpellList(); renderCasters(); } });
        }
        const nameBtn = el('button', { cls: 'sp-name', type: 'button', text: marked.name });
        nameBtn.addEventListener('click', () => showSpell(r.key, marked.name));
        const tagText = sub ? '' : firstColTag[r.first] || (r.toggles === 'prepared' ? '' : r.first && r.first.length <= 4 ? r.first.toUpperCase() : '');
        const tags = marked.tags.concat(tagText ? [el('span', { cls: 'tag', text: tagText + (r.toggles === 'used' && r.on ? ', used' : '') })] : []);
        const save = r.save && !/^[–-]$/.test(r.save) ? r.save + ' save' : '';
        const meta = [r.time, r.range, r.components, r.duration, save, r.school.trim(), r.book ? r.book + ' ' + r.pageRef : ''].filter(Boolean).join(' · ');
        const opts = r.button ? el('button', { cls: 'btn sm more', type: 'button', 'data-mpmb': r.button, 'data-modifier': '1', 'data-title': r.name, 'aria-label': r.name + ': options', text: '⋯' }) : el('span');
        const li = el('li', { cls: sub ? 'spell sub' : 'spell' }, [left, el('div', {}, [el('div', {}, [nameBtn].concat(tags)), el('div', { cls: 'meta', text: meta }), diced(el('div', { cls: 'desc', text: r.description }))]), opts]);
        if (sub) partsOf(sub, ck + '|' + r.parent).append(li); else { into.append(li); placed[r.key] = li; }
      }
    }
    for (const d of box.querySelectorAll('.spell-more')) {
      const n = d.querySelectorAll('ul > li.spell:not(.sub)').length;
      if (!d.querySelector('ul').children.length) { d.remove(); continue; }
      d.querySelector('summary').textContent = 'Not prepared (' + n + ')';
      if (!d.previousElementSibling.children.length) d.previousElementSibling.remove();   // nothing prepared at this level
    }
    // the abbreviations in MPMB's short spell texts, from its spell sheet glossary (its first line, the marks, the
    // app shows as tags), folded under the list
    const g = el('details', { cls: 'spell-more spell-gloss' }, [el('summary', { text: 'Abbreviations' }),
      el('dl', {}, [].concat(...GLOSSARY.map(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])))]);
    g.open = openFolds.has('glossary');
    g.addEventListener('toggle', () => { if (g.open) openFolds.add('glossary'); else openFolds.delete('glossary'); });
    box.append(g);
  }
  const openFolds = new Set();
  // a spell's parts (Control Water: Flood…, the sheet's own short lines per option) fold inside the spell's line,
  // closed until opened ("4 options"): the spell's full text already has them; the fold keeps their numbers and dice at hand
  function partsOf(li, key) {
    let d = li.querySelector(':scope > details.spell-parts');
    if (!d) {
      d = el('details', { cls: 'spell-parts' }, [el('summary'), el('ul', { cls: 'spells-ul' })]);
      d.open = openFolds.has('parts|' + key);
      d.addEventListener('toggle', () => { if (d.open) openFolds.add('parts|' + key); else openFolds.delete('parts|' + key); });
      li.append(d);
    }
    const ul = d.querySelector('ul');
    const n = ul.children.length + 1;
    d.querySelector('summary').textContent = n + (n === 1 ? ' option' : ' options');
    return ul;
  }
  const GLOSSARY = [
    ['+1d6/SL', '+1d6 for each spell slot level above the spell’s level'],
    ['30-ft rad', '30-foot radius sphere centred on a point within range'],
    ['S:30-ft rad', 'Self: 30-foot radius emanation centred on the caster'],
    ['20-ft cu', 'Cube, 20 ft a side'],
    ['5-ft sq', 'Square, 5 ft a side'],
    ['all (crea)', 'All creatures within the spell’s area'],
    ['any (crea)', 'Any creatures you choose within the spell’s area'],
    ['Conc, 1 min', 'Concentration, up to 1 minute'],
    ['M† / Mƒ', 'Costly material component; †: consumed, ƒ: not consumed'],
    ['25gp cons', 'Material component worth 25 gp, consumed by the spell'],
    ['see B / book', 'The short description is far from complete: check the book'],
    ['cast/enter/end', 'Takes effect when cast, when a target enters the area or ends its turn there, or when the area enters its space; once per turn per target'],
    ['Act', 'Action'], ['Bns', 'Bonus action'], ['React', 'Reaction'],
    ['Adv / Dis', '(Dis)advantage'], ['atk', 'Attack (roll)'], ['chk / check', 'Ability check'], ['dmg', 'Damage'],
    ['CL', 'Character level'], ['SL', 'Spell slot level'], ['PR', 'Prepared'],
    ['rnd', 'Round(s)'], ['SoT', 'Start of turn'], ['EoT', 'End of turn'],
    ['obj', 'Object(s)'], ['obsc', 'Obscured'], ['dif. ter.', 'Difficult terrain'],
  ];
  async function showSpell(key, name) {
    const dlg = $('#spell-info');
    $('#si-title').textContent = name;
    const body = $('#si-body');
    body.textContent = 'Loading…';
    dlg.showModal();
    $('#si-close').onclick = () => dlg.close();
    let d = null;
    try { d = await state.worker.call('spellDetails', { key }); } catch (e) { /* shown below */ }
    body.textContent = '';
    if (!d) { body.append(el('p', { cls: 'note', text: 'No details found for this spell.' })); return; }
    $('#si-title').textContent = d.name;
    body.append(el('div', { cls: 'hint', text: [d.level === 0 ? 'Cantrip' : LEVEL_NAMES[d.level], d.school, d.ritual ? 'ritual' : '', d.reqLoS ? 'needs a target you can see' : ''].filter(Boolean).join(' · ') }));
    const dl = el('dl', { cls: 'kv' });
    for (const [k, v] of [['Casting time', d.time], ['Range', d.range], ['Components', d.components + (d.compMaterial ? ' (' + d.compMaterial + ')' : '')], ['Duration', d.duration], ['Save', d.save], ['Source', d.source]]) if (v) dl.append(el('dt', { text: k }), el('dd', { text: v }));
    body.append(dl);
    for (const p of String(d.text).replace(/\r\n?/g, '\n').split(/\n+/)) if (p.trim()) { const pe = el('p', { cls: 'notice-msg' }); inlineMarkup(p.trim(), pe); body.append(pe); }
    U.diceText(body);
  }

  // Choosing spells: the class spell list in one place (cantrips, then each level up to the highest the character can
  // cast), with a switch per spell: Known for cantrips; Book and Prepared for a spellbook caster; Prepared for a caster
  // that prepares from the whole list; Known for a known-spells caster. Saving makes the spell list right away, with
  // MPMB's "Prepared spells only" for casters that prepare, so the Spells tab shows what can be cast today.
  const picker = { caster: null, picks: null, mine: false, level: 'all', sort: 'level', search: '', open: new Set() };
  // the search, All/Mine, level and sort choices are remembered on this device (browser storage may be unavailable)
  const PREFS = 'mpmb-app:spell-picker';
  try { const p = JSON.parse(localStorage.getItem(PREFS) || '{}'); for (const k of ['mine', 'level', 'sort', 'search']) if (p[k] !== undefined) picker[k] = p[k]; } catch (e) { /* defaults */ }
  function savePickerPrefs() { try { localStorage.setItem(PREFS, JSON.stringify({ mine: picker.mine, level: picker.level, sort: picker.sort, search: picker.search })); } catch (e) { /* not kept */ } }
  const spellText = new Map();   // key -> full text from MPMB, fetched when a spell is unfolded
  function casterKind(c) { return c.spells && c.spells.book ? 'book' : c.prepared ? 'list' : c.spells ? 'known' : c.bonus ? 'bonus' : 'none'; }
  function openPicker(key) {
    const o = state.spellOpts;
    picker.picks = {};
    for (const c of o.casters) picker.picks[c.key] = { cantrips: new Set(c.cantrips ? c.cantrips.chosen : []), spells: new Set(c.spells ? c.spells.chosen : []), prepared: new Set(c.prepared ? c.prepared.chosen : []), bonus: c.bonus ? c.bonus.map((s) => s.chosen || '') : null };
    picker.caster = o.casters.filter((c) => c.key === key)[0];
    picker.open.clear();
    $('#picker-title').textContent = (picker.caster.name || picker.caster.key) + ': spells';
    $('#picker-search').value = picker.search;
    renderPicker();
    $('#picker').showModal();
    $('#picker-body').scrollTop = 0;
  }
  // the spells offered for each level: a spellbook or known-spells caster picks from MPMB's class list; a caster that
  // prepares from the whole list picks from MPMB's prepare list. Both stop at the highest level it can cast.
  function pickerRows(c) {
    const info = state.spellOpts.spells;
    const lvl = (k) => (info[k] ? info[k].level : 0);
    const max = c.maxLevel || 9;
    const rows = [];
    // MPMB marks rituals with " (R)" in its lists; the grey line under the name already says "ritual"
    const clean = (n) => String(n).replace(/\s*\(R\)\s*$/, '');
    if (c.cantrips) for (const s of c.cantrips.list) rows.push({ key: s.key, name: clean(s.name), level: 0 });
    const src = c.spells ? c.spells.list : c.prepared && !c.prepared.fromBook ? c.prepared.list : [];
    const seen = new Set();
    for (const s of src) if (lvl(s.key) >= 1 && lvl(s.key) <= max && !seen.has(s.key)) { seen.add(s.key); rows.push({ key: s.key, name: clean(s.name), level: lvl(s.key) }); }
    rows.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    return rows;
  }
  function pickerLimits(c) {
    const p = picker.picks[c.key], kind = casterKind(c);
    const out = [];
    if (c.cantrips) out.push({ id: 'cantrips', label: 'Cantrips', n: p.cantrips.size, max: c.cantrips.count });
    if (kind === 'book') out.push({ id: 'spells', label: 'Spellbook', n: p.spells.size, max: 0 });
    if (kind === 'known') out.push({ id: 'spells', label: 'Spells known', n: p.spells.size, max: c.spells.count });
    if (c.prepared && (c.prepared.count || kind === 'book')) out.push({ id: 'prepared', label: 'Prepared', n: p.prepared.size, max: c.prepared.count });
    if (c.bonus) out.push({ id: 'bonus', label: 'Bonus spells', n: p.bonus.filter(Boolean).length, max: c.bonus.length });
    return out;
  }
  function renderPicker() {
    const c = picker.caster, p = picker.picks[c.key], kind = casterKind(c);
    const limits = pickerLimits(c);
    const lim = {};
    for (const l of limits) lim[l.id] = l;
    const counts = $('#picker-counts');
    counts.textContent = '';
    for (const l of limits) counts.append(el('span', { cls: 'chip' + (l.max && l.n === l.max ? ' full' : l.max && l.n > l.max ? ' over' : ''), text: l.label + ' ' + l.n + (l.max ? '/' + l.max : '') }));
    counts.hidden = !limits.length;
    $('#picker-all').setAttribute('aria-pressed', picker.mine ? 'false' : 'true');
    $('#picker-mine').setAttribute('aria-pressed', picker.mine ? 'true' : 'false');
    $('#picker-bylevel').setAttribute('aria-pressed', picker.sort === 'level' ? 'true' : 'false');
    $('#picker-az').setAttribute('aria-pressed', picker.sort === 'name' ? 'true' : 'false');
    // level chips: only the levels this caster has on its list
    const allRows = pickerRows(c);
    const levels = [];
    for (const r of allRows) if (levels.indexOf(r.level) === -1) levels.push(r.level);
    if (picker.level !== 'all' && levels.indexOf(picker.level) === -1) picker.level = 'all';
    const chips = $('#picker-levels');
    chips.textContent = '';
    for (const lv of ['all'].concat(levels)) {
      const label = lv === 'all' ? 'Any level' : lv === 0 ? 'Cantrips' : LEVEL_NAMES[lv].replace(' level', '');
      chips.append(el('button', { type: 'button', 'data-level': String(lv), 'aria-pressed': picker.level === lv ? 'true' : 'false', text: label }));
    }
    const notes = { book: 'Add spells to your spellbook, then prepare the ones you want today.', list: 'Prepare the spells you want today from your class list.', known: 'Choose the spells you know.', bonus: 'Choose the spells this gives you.', none: 'There is nothing to choose here: the sheet adds these spells itself.' };
    $('#picker-note').textContent = notes[kind] + (c.maxLevel ? ' You can cast spells up to ' + LEVEL_NAMES[c.maxLevel].toLowerCase() + '.' : '');
    const q = picker.search.trim().toLowerCase();
    const info = state.spellOpts.spells;
    const ul = $('#picker-list');
    const body = $('#picker-body');
    const keep = body.scrollTop;
    ul.textContent = '';
    let level = null;
    const full = (id) => lim[id] && lim[id].max && lim[id].n >= lim[id].max;
    // bonus spells (Magic Initiate and the like): one drop-down per slot, from that slot's own list in MPMB
    if (c.bonus) {
      ul.append(el('li', { cls: 'lv', text: 'Bonus spells' }));
      c.bonus.forEach((slot, i) => {
        const id = 'pick-bonus-' + i;
        const sel = el('select', { cls: 'in', id, 'data-bonus': String(i) }, [el('option', { value: '', text: 'Choose a spell' })].concat(slot.list.filter((s) => s.name.trim()).map((s) => el('option', { value: s.key, text: s.name.replace(/\s*\(R\)\s*$/, '') }))));
        sel.value = p.bonus[i] || '';
        ul.append(el('li', { cls: 'pk-bonus' }, [el('label', { cls: 'f', for: id }, [el('span', { text: slot.label })]), sel]));
      });
    }
    const rows = allRows.slice();
    if (picker.sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name));
    for (const r of rows) {
      const isCantrip = r.level === 0;
      const mine = isCantrip ? p.cantrips.has(r.key) : p.spells.has(r.key) || p.prepared.has(r.key);
      if (picker.mine && !mine) continue;
      if (picker.level !== 'all' && r.level !== picker.level) continue;
      if (q && r.name.toLowerCase().indexOf(q) === -1) continue;
      // by level: a heading per level; A–Z: the level goes in the grey line instead
      if (picker.sort === 'level' && r.level !== level) { level = r.level; ul.append(el('li', { cls: 'lv', text: LEVEL_NAMES[level] })); }
      // the switches for this caster
      const pills = [];
      const pill = (part, label, on, disabled) => { const b = el('button', { cls: 'pill', type: 'button', 'aria-pressed': on ? 'true' : 'false', 'data-part': part, 'data-key': r.key, text: label, 'aria-label': label + ': ' + r.name }); b.disabled = !!disabled; pills.push(b); };
      if (isCantrip) pill('cantrips', 'Known', p.cantrips.has(r.key), !p.cantrips.has(r.key) && full('cantrips'));
      else if (kind === 'book') { pill('spells', 'Book', p.spells.has(r.key), false); pill('prepared', 'Prepared', p.prepared.has(r.key), !p.spells.has(r.key) || (!p.prepared.has(r.key) && full('prepared'))); }
      else if (kind === 'list') pill('prepared', 'Prepared', p.prepared.has(r.key), !p.prepared.has(r.key) && full('prepared'));
      else if (kind === 'known') pill('spells', 'Known', p.spells.has(r.key), !p.spells.has(r.key) && full('spells'));
      const d = info[r.key] || {};
      const open = picker.open.has(r.key);
      const li = el('li', { cls: 'pk' + (open ? ' open' : '') }, [
        el('div', { cls: 'pk-main' }, [
          el('button', { cls: 'pk-name', type: 'button', 'data-open': r.key, 'aria-expanded': open ? 'true' : 'false', text: r.name }),
          el('div', { cls: 'meta', text: [picker.sort === 'name' ? (r.level === 0 ? 'Cantrip' : LEVEL_NAMES[r.level]) : '', d.school, d.time, d.range, d.ritual ? 'ritual' : '', d.source].filter(Boolean).join(' · ') }),
        ]),
        el('div', { cls: 'pk-toggles' }, pills),
      ]);
      if (open) {
        const box = el('div', { cls: 'pk-text' });
        const t = spellText.get(r.key);
        if (t) { const dl = [t.components, t.duration].filter(Boolean).join(' · '); if (dl) box.append(el('div', { cls: 'hint', text: dl })); for (const para of String(t.text).replace(/\r\n?/g, '\n').split(/\n+/)) if (para.trim()) { const pe = el('p'); inlineMarkup(para.trim(), pe); box.append(pe); } }
        else box.append(el('p', { cls: 'muted', text: d.description || 'Loading…' }));
        li.append(diced(box));
      }
      ul.append(li);
    }
    if (!ul.children.length && kind !== 'none') ul.append(el('li', { cls: 'note', text: q ? 'No spells match “' + q + '”.' : picker.mine ? 'Nothing chosen here yet. Switch to All to pick spells.' : 'Nothing to choose here.' }));
    $('#picker-bar').hidden = kind === 'none' || kind === 'bonus';
    body.scrollTop = keep;
  }
  async function unfoldSpell(key) {
    if (picker.open.has(key)) picker.open.delete(key); else picker.open.add(key);
    renderPicker();
    if (picker.open.has(key) && !spellText.has(key)) {
      try { const t = await state.worker.call('spellDetails', { key }); if (t) spellText.set(key, t); } catch (e) { /* the short description stays */ }
      renderPicker();
    }
  }
  function wireSpells() {
    $('#spells-toggle').addEventListener('click', async () => {
      if (!state.charKey) return;
      state.hideSpells = !state.hideSpells;
      showSpells();
      state.view.hideSpells = state.hideSpells;
      await U.idbPut('view:' + state.charKey, state.view);
    });
    $('#picker-list').addEventListener('change', (e) => {
      const s = e.target.closest('[data-bonus]');
      if (!s) return;
      picker.picks[picker.caster.key].bonus[Number(s.dataset.bonus)] = s.value;
      renderPicker();
    });
    $('#picker-list').addEventListener('click', (e) => {
      const o = e.target.closest('[data-open]');
      if (o) { unfoldSpell(o.dataset.open); return; }
      const b = e.target.closest('[data-part]');
      if (!b || b.disabled) return;
      const p = picker.picks[picker.caster.key], set = p[b.dataset.part], key = b.dataset.key;
      if (set.has(key)) { set.delete(key); if (b.dataset.part === 'spells') p.prepared.delete(key); }   // out of the book: not prepared either
      else set.add(key);
      renderPicker();
    });
    // changing what is shown starts the list from the top; the choices are remembered
    const refilter = () => { savePickerPrefs(); renderPicker(); $('#picker-body').scrollTop = 0; };
    $('#picker-search').addEventListener('input', (e) => { picker.search = e.target.value; refilter(); });
    $('#picker-all').addEventListener('click', () => { picker.mine = false; refilter(); });
    $('#picker-mine').addEventListener('click', () => { picker.mine = true; refilter(); });
    $('#picker-bylevel').addEventListener('click', () => { picker.sort = 'level'; refilter(); });
    $('#picker-az').addEventListener('click', () => { picker.sort = 'name'; refilter(); });
    $('#picker-levels').addEventListener('click', (e) => {
      const b = e.target.closest('[data-level]');
      if (!b) return;
      picker.level = b.dataset.level === 'all' ? 'all' : Number(b.dataset.level);
      refilter();
    });
    $('#picker-close').addEventListener('click', () => $('#picker').close());
    $('#picker-save').addEventListener('click', async () => {
      $('#picker').close();
      await makeSpellList(currentPicks());
    });
    $('#spells-update').addEventListener('click', () => makeSpellList(showPrepared({})));
    $('#spells-remove').addEventListener('click', async () => {
      const res = await send('removeSpells', {});
      if (res) { state.sheet = res.sheet; renderSpellList(); toast('Spell list removed.'); }
    });
  }
  // the picks for every caster as MPMB's spell dialogs keep them
  function currentPicks() {
    const picks = {};
    for (const k in picker.picks) { const p = picker.picks[k]; picks[k] = { cantrips: Array.from(p.cantrips), spells: Array.from(p.spells), prepared: Array.from(p.prepared) }; if (p.bonus) picks[k].bonus = p.bonus.slice(); }
    return showPrepared(picks);
  }
  // casters that prepare get MPMB's "Prepared spells only" (3), so the list shows what can be cast today;
  // known-spells casters show all their spells (2)
  function showPrepared(picks) {
    for (const c of (state.spellOpts && state.spellOpts.casters) || []) {
      if (!c.show) continue;
      picks[c.key] = picks[c.key] || {};
      picks[c.key].show = c.prepared && c.show.choices.some((x) => x.value === 3) ? 3 : 2;
    }
    return picks;
  }
  // glossary: MPMB's Glossary option, kept as the list has it unless changed; done: the toast (the list stays where
  // the user is, rather than jumping to it)
  async function makeSpellList(picks, glossary, done) {
    if (glossary === undefined) glossary = !!(state.sheet && state.sheet.glossary);
    const res = await send('chooseSpells', { picks: picks || {}, glossary });
    if (!res) return;
    state.sheet = res.sheet;
    renderSpellList();
    if (res.errors && res.errors.length) await showNotice(res.alerts.concat(res.errors.map((m) => ({ title: 'Script error', msg: m }))), 'The sheet reported a problem');
    else { const n = res.sheet.rows.filter((r) => !r.parent).length; toast(done || 'Spell list ready: ' + n + (n === 1 ? ' spell.' : ' spells.')); }
    refreshSpells(true);
    if (!done) goTo('spell-list-card', 'spells');
  }
  // after a class or level change: MPMB leaves the spell list as it was (as in Acrobat, where you generate it again),
  // so the app makes it again with the same choices, for the new level's spells, slots and cantrip damage
  async function updateSpellList() {
    if (!(state.sheet && state.sheet.pages)) return;
    await makeSpellList(showPrepared({}), undefined, 'Spell list updated for the new classes and levels.');
  }

  Object.assign(U, {
    spellsSoon, renderCasters, renderSpellList, refreshSpells, wireSpells, showSpells, updateSpellList
  });
})();
