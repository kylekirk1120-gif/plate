// Plate: a personal food log. Everything is stored on this device (localStorage).
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON = {
  left: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  scan: '<svg viewBox="0 0 24 24"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 8v8M10 8v8M13.5 8v8M17 8v8"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 3L5 14h6l-1 7 8-11h-6z"/></svg>',
  pencil: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/></svg>',
  glass: '<svg viewBox="0 0 30 36"><path d="M6 6h18l-2.2 25a2 2 0 0 1-2 1.8h-9.6a2 2 0 0 1-2-1.8z"/><path d="M6 6h18l-2.2 25a2 2 0 0 1-2 1.8h-9.6a2 2 0 0 1-2-1.8z" fill="none"/></svg>',
};
const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snacks']];
const MEAL_NAME = Object.fromEntries(MEALS);
// Nutrient slots, per 100 g (or per 100 "units" for quick adds): kcal, protein, carbs, fat, fiber, sugar, sodium (mg)
const K = 0, P = 1, C = 2, F = 3, FIB = 4, SUG = 5, NA = 6;

// ------------------------------------------------------------------ state
const STORE = 'plate';
const DEFAULT = {
  v: 1,
  goals: { kcal: 2000, p: 140, c: 200, f: 67, water: 8, set: false },
  profile: { sex: 'male', age: 30, ft: 5, inch: 10, lb: 180, activity: 1.375, goal: 'maintain', pace: 1 },
  days: {},      // 'YYYY-MM-DD' -> { items: [entry], water: n }
  myFoods: [],   // foods you created
  meals: [],     // saved meals: { id, name, items: [{ food, portion, qty }] }
  weights: [],   // { d: 'YYYY-MM-DD', lb }
  barcodes: {},  // barcode -> food (cached lookups)
  ai: { key: '' },
};
let S = load();
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && s.v) return { ...structuredClone(DEFAULT), ...s, goals: { ...DEFAULT.goals, ...s.goals }, profile: { ...DEFAULT.profile, ...s.profile }, ai: { ...DEFAULT.ai, ...s.ai } };
  } catch (e) { /* fall through */ }
  return structuredClone(DEFAULT);
}
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { toast('Could not save: this device is out of storage.'); }
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ------------------------------------------------------------------ dates
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
let day = today();
function dayTitle(s) {
  if (s === today()) return 'Today';
  if (s === addDays(today(), -1)) return 'Yesterday';
  if (s === addDays(today(), 1)) return 'Tomorrow';
  return fromIso(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
const dayData = (s, make) => S.days[s] || (make ? (S.days[s] = { items: [], water: 0 }) : { items: [], water: 0 });
function defaultMeal() {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (h < 10.5) return 'breakfast';
  if (h < 14.5) return 'lunch';
  if (h >= 17 && h < 21.5) return 'dinner';
  return 'snack';
}

// ------------------------------------------------------------------ nutrition math
const fmt = (x) => (x >= 10 || x === 0 ? Math.round(x) : Math.round(x * 10) / 10);
const grams = (food, portion, qty) => (food.portions[portion] ? food.portions[portion][1] : 1) * qty;
function nutrients(food, portion, qty) {
  const g = grams(food, portion, qty);
  return food.n.map((v) => (v || 0) * g / 100);
}
function sum(items) {
  const t = [0, 0, 0, 0, 0, 0, 0];
  for (const it of items) it.n.forEach((v, i) => { t[i] += v; });
  return t;
}
function portionLabel(food, portion, qty) {
  const p = food.portions[portion];
  if (!p) return `${fmt(qty)} g`;
  const q = qty === 1 ? '' : `${fmt(qty)} × `;
  return `${q}${p[0]}${p[0] === 'g' || /\bg\b|grams?/.test(p[0]) ? '' : ` (${Math.round(p[1] * qty)} g)`}`;
}
const gramPortion = (food) => { let i = food.portions.findIndex((p) => p[0] === 'g'); if (i < 0) { food.portions.push(['g', 1]); i = food.portions.length - 1; } return i; };

// ------------------------------------------------------------------ food database (USDA FNDDS)
let DB = null, dbLoading = null;
function loadDB() {
  if (DB) return Promise.resolve(DB);
  dbLoading ||= fetch('data/foods.json').then((r) => r.json()).then((d) => {
    DB = d.foods.map((f, i) => ({ key: 'u' + i, name: f[0], cat: d.categories[f[1]], n: [f[2], f[3], f[4], f[5], f[6], f[7], f[8]], portions: [...f[9], ['g', 1]], low: f[0].toLowerCase(), common: !!f[10] }));
    return DB;
  });
  return dbLoading;
}
// Everyday words the USDA names don't use.
const SYNONYMS = { coke: 'cola', pepsi: 'cola', soda: 'soft drink', pop: 'soft drink', oj: 'orange juice', fries: 'french fries', pb: 'peanut butter', pbj: 'peanut butter jelly', burger: 'hamburger', hotdog: 'hot dog', spaghetti: 'spaghetti', mac: 'macaroni', 'mac&cheese': 'macaroni cheese', latte: 'latte', smoothie: 'smoothie', tuna: 'tuna', steak: 'steak', shake: 'shake', whey: 'whey' };
const singular = (w) => (w.length > 3 && !/ss$/.test(w) ? w.replace(/(ies)$/, 'y').replace(/(oes|ches|shes)$/, (m) => m.slice(0, -2)).replace(/s$/, '') : w);
const words = (s) => s.toLowerCase().replace(/[^a-z0-9%' ]+/g, ' ').split(/\s+/).filter(Boolean);
function search(q) {
  let qs = words(q);
  if (!qs.length) return [];
  if (qs.length === 1 && SYNONYMS[qs[0]]) qs = words(SYNONYMS[qs[0]]);
  const phrase = qs.map(singular).join(' ');
  const mine = S.myFoods.map((f) => ({ ...f, low: (f.name + ' ' + (f.brand || '')).toLowerCase(), mine: true }));
  const scored = [];
  for (const f of [...mine, ...Object.values(S.barcodes).map((f) => ({ ...f, low: (f.name + ' ' + (f.brand || '')).toLowerCase(), scanned: true })), ...(DB || [])]) {
    const ws = words(f.low);
    let ok = true, score = 0;
    for (const t of qs) {
      const st = singular(t);
      const at = ws.findIndex((w) => w.startsWith(t) || w.startsWith(st));
      if (at < 0) { ok = false; break; }
      score += at * 3 + (ws[at] === t ? 0 : 2);
    }
    if (!ok) continue;
    const first = singular(f.low.split(',')[0].trim().replace(/\s*\(.*\)$/, ''));
    if (first === phrase) score -= 10;          // "Egg, whole, fried" for "eggs"
    else if (f.low.startsWith(qs[0])) score -= 6;
    score += f.low.split(',').length * 2 + f.low.length / 25;
    if (/\braw\b|\bplain\b|\bbrewed\b|\bnfs\b/.test(f.low)) score -= 2;
    if (/fast food|restaurant|as ingredient|from frozen|gluten-free|school|\bstyle\b|ns as to/.test(f.low)) score += 3;
    if (f.common) score -= 16;
    if (f.mine || f.scanned) score -= 30;
    scored.push([score, f]);
  }
  scored.sort((a, b) => a[0] - b[0]);
  return scored.slice(0, 60).map((x) => x[1]);
}
function recentFoods() {
  const seen = new Map();
  const keys = Object.keys(S.days).sort().reverse().slice(0, 45);
  for (const k of keys) for (const it of [...S.days[k].items].reverse()) {
    const id = it.food.key || it.food.name;
    if (!seen.has(id)) seen.set(id, it);
    if (seen.size >= 25) break;
  }
  return [...seen.values()];
}

// ------------------------------------------------------------------ toast & sheet
let toastTimer;
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (action ? ` <button>${esc(action.label)}</button>` : '');
  t.hidden = false;
  if (action) $('button', t).onclick = () => { t.hidden = true; action.run(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? 5000 : 2600);
}
let onSheetClose = null;
function openSheet(html, { full = false, onClose } = {}) {
  closeSheet(true);
  const sh = $('#sheet');
  sh.classList.toggle('full', full);
  // A fresh card each time, so listeners from the last sheet can't fire again.
  const card = document.createElement('div');
  card.className = 'sheet-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true');
  card.innerHTML = '<div class="grab"></div>' + html;
  $('.sheet-card', sh).replaceWith(card);
  sh.hidden = false;
  onSheetClose = onClose || null;
  return card;
}
function closeSheet(quiet) {
  const sh = $('#sheet');
  if (sh.hidden) return;
  sh.hidden = true;
  const f = onSheetClose; onSheetClose = null;
  if (f) f();
  if (!quiet) render();
}
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet' || e.target.closest('[data-close]')) closeSheet(); });
const head = (title) => `<div class="shead"><h2>${esc(title)}</h2><button class="x" data-close aria-label="Close">${ICON.x}</button></div>`;

// ------------------------------------------------------------------ Today
function render() {
  const v = $('.view.active').id;
  if (v === 'view-today') renderToday();
  if (v === 'view-progress') renderProgress();
  if (v === 'view-me') renderMe();
}
function bar(label, have, goal, color) {
  const pct = goal ? Math.min(100, have / goal * 100) : 0;
  return `<div class="macro"><div class="top"><b>${label}</b><span>${fmt(have)} / ${goal} g</span></div><div class="mbar"><i style="width:${pct}%;background:${color}"></i></div></div>`;
}
function renderToday() {
  const d = dayData(day);
  const t = sum(d.items);
  const g = S.goals;
  const left = g.kcal - t[K];
  const R = 56, CIRC = 2 * Math.PI * R;
  const frac = Math.min(1, t[K] / g.kcal);
  const yest = dayData(addDays(day, -1));
  $('#view-today').innerHTML = `
    <div class="dayhead"><button data-day="-1" aria-label="Previous day">${ICON.left}</button><h1>${dayTitle(day)}</h1>
      <button data-day="1" aria-label="Next day" ${day >= addDays(today(), 1) ? 'disabled' : ''}>${ICON.right}</button></div>
    ${!S.goals.set && day === today() && !d.items.length ? `<div class="note">New here? <button class="link" data-go="me">Set your goals</button> so Plate knows how much to aim for. Tap + to log your first food.</div>` : ''}
    <div class="card">
      <div class="summary">
        <div class="ring ${left < 0 ? 'over' : ''}"><svg viewBox="0 0 132 132"><circle class="track" cx="66" cy="66" r="${R}"/><circle class="bar" cx="66" cy="66" r="${R}" stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC * (1 - frac)}"/></svg>
          <div class="mid"><span class="big">${Math.abs(Math.round(left)).toLocaleString()}</span><span class="lbl">${left < 0 ? 'over' : 'left'}</span></div></div>
        <div class="macros">${bar('Protein', t[P], g.p, 'var(--p)')}${bar('Carbs', t[C], g.c, 'var(--c)')}${bar('Fat', t[F], g.f, 'var(--f)')}</div>
      </div>
      <div class="eaten"><div><b>${Math.round(t[K]).toLocaleString()}</b>eaten</div><div><b>${g.kcal.toLocaleString()}</b>goal</div><div><b>${fmt(t[FIB])} g</b>fiber</div><div><b>${Math.round(t[NA]).toLocaleString()}</b>mg sodium</div></div>
    </div>
    ${MEALS.map(([m, name]) => {
      const items = d.items.filter((x) => x.meal === m);
      const yItems = yest.items.filter((x) => x.meal === m);
      const kc = Math.round(sum(items)[K]);
      return `<div class="card meal"><div class="mh"><b>${name}</b><span>${items.length ? kc.toLocaleString() + ' cal' : ''}</span><button data-add="${m}">+ Add</button></div>
        ${items.map((it) => `<button class="entry" data-entry="${it.id}"><div class="n"><div>${esc(it.food.name)}</div><small>${esc(portionLabel(it.food, it.portion, it.qty))}${it.food.brand ? ' · ' + esc(it.food.brand) : ''}</small></div><span class="k">${Math.round(it.n[K])}</span></button>`).join('')}
        ${!items.length && yItems.length ? `<button class="copy" data-copy="${m}">Same as ${day === today() ? 'yesterday' : addDays(day, -1) === today() ? 'today' : 'the day before'}? <b>Copy ${yItems.length} item${yItems.length > 1 ? 's' : ''} (${Math.round(sum(yItems)[K])} cal)</b></button>` : ''}
        ${!items.length && !yItems.length ? '<div class="empty-meal">Nothing yet</div>' : ''}
        ${items.length > 1 ? `<button class="copy" data-savemeal="${m}">Save as a meal to add again in one tap</button>` : ''}</div>`;
    }).join('')}
    <div class="card water"><div class="t">Water <span>${d.water} of ${g.water} cups</span></div>
      ${Array.from({ length: Math.max(g.water, d.water + 1) }, (_, i) => `<button class="glass ${i < d.water ? 'full' : ''}" data-water="${i + 1}" aria-label="${i + 1} cups">${ICON.glass}</button>`).join('')}</div>
    <button class="btn ghost" id="send">Send to Fieldstone</button>
    <p class="small dim">Choose OneDrive, and Fieldstone on your computer picks it up.</p>`;
}
$('#view-today').addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.day) { day = addDays(day, +t.dataset.day); renderToday(); return; }
  if (t.dataset.go) { go(t.dataset.go); return; }
  if (t.id === 'send') { shareLog(); return; }
  if (t.dataset.add) { openAdd(t.dataset.add); return; }
  if (t.dataset.entry) { const it = dayData(day).items.find((x) => x.id === t.dataset.entry); if (it) openPortion(it.food, { entry: it }); return; }
  if (t.dataset.copy) {
    const src = dayData(addDays(day, -1)).items.filter((x) => x.meal === t.dataset.copy);
    const d = dayData(day, true);
    for (const it of src) d.items.push({ ...structuredClone(it), id: uid() });
    save(); renderToday(); toast(`Copied ${src.length} item${src.length > 1 ? 's' : ''} to ${MEAL_NAME[t.dataset.copy]}`);
    return;
  }
  if (t.dataset.savemeal) { saveMealPrompt(t.dataset.savemeal); return; }
  if (t.dataset.water) {
    const d = dayData(day, true);
    const n = +t.dataset.water;
    d.water = d.water === n ? n - 1 : n; // tapping the last full glass empties it
    save(); renderToday();
  }
});
function saveMealPrompt(meal) {
  const items = dayData(day).items.filter((x) => x.meal === meal);
  const card = openSheet(`${head('Save as a meal')}<p class="dim small">Saves these ${items.length} foods together, so next time you can add them all with one tap.</p>
    <label class="field">Name<input id="mealname" value="${esc(MEAL_NAME[meal])} usual" maxlength="60"></label>
    <div class="small dim" style="margin-top:10px">${items.map((i) => esc(i.food.name)).join(' · ')}</div>
    <button class="btn" id="savemeal">Save meal</button>`);
  $('#savemeal', card).onclick = () => {
    S.meals.push({ id: uid(), name: $('#mealname', card).value.trim() || 'Meal', items: items.map((i) => ({ food: i.food, portion: i.portion, qty: i.qty })) });
    save(); closeSheet(); toast('Meal saved. Find it under Add.');
  };
}

// ------------------------------------------------------------------ Add food
let addMeal = 'breakfast';
async function openAdd(meal) {
  addMeal = meal || defaultMeal();
  const card = openSheet(`${head('Add food')}
    <div class="chips">${MEALS.map(([m, n]) => `<button class="chip ${m === addMeal ? 'on' : ''}" data-meal="${m}">${n}</button>`).join('')}</div>
    <div class="search">${ICON.search}<input id="q" type="search" placeholder="Search foods, e.g. banana, chicken breast" autocomplete="off" enterkeyhint="search"></div>
    <div class="ways"><button data-way="scan">${ICON.scan}Scan</button><button data-way="photo">${ICON.camera}Photo</button><button data-way="quick">${ICON.bolt}Quick add</button><button data-way="create">${ICON.pencil}New food</button></div>
    <div class="results" id="results"></div>`, { full: true });
  showResults('');
  loadDB().then(() => showResults($('#q', card)?.value || ''));
  const q = $('#q', card);
  let tm;
  q.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => showResults(q.value), 120); });
  card.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.meal) { addMeal = b.dataset.meal; $$('.chip', card).forEach((c) => c.classList.toggle('on', c === b)); return; }
    if (b.dataset.way === 'scan') { openScan(); return; }
    if (b.dataset.way === 'photo') { startPhoto(); return; }
    if (b.dataset.way === 'quick') { openQuick(); return; }
    if (b.dataset.way === 'create') { openCreate(q.value); return; }
    if (b.dataset.food) { openPortion(resultFoods[b.dataset.food]); return; }
    if (b.dataset.recent) { const it = recentFoods()[b.dataset.recent]; openPortion(it.food, { portion: it.portion, qty: it.qty }); return; }
    if (b.dataset.meal2) {
      const m = S.meals.find((x) => x.id === b.dataset.meal2);
      const d = dayData(day, true);
      for (const it of m.items) d.items.push({ id: uid(), meal: addMeal, food: it.food, portion: it.portion, qty: it.qty, n: nutrients(it.food, it.portion, it.qty) });
      save(); closeSheet(); toast(`Added ${m.name} to ${MEAL_NAME[addMeal]}`);
    }
    if (b.dataset.delmeal) {
      S.meals = S.meals.filter((x) => x.id !== b.dataset.delmeal); save(); showResults(q.value);
    }
  });
  setTimeout(() => { if (matchMedia('(pointer:fine)').matches) q.focus(); }, 50);
}
let resultFoods = [];
function foodRow(f, i, attr = 'food') {
  const p = f.portions[0];
  const kc = Math.round(f.n[K] * (p ? p[1] : 100) / 100);
  return `<button class="food" data-${attr}="${i}"><div class="n">${esc(f.name)}<small>${f.brand ? esc(f.brand) + ' · ' : ''}${kc} cal · ${esc(p ? p[0] : '100 g')}${f.mine ? ' · My food' : ''}</small></div><span class="plus">${ICON.plus}</span></button>`;
}
function showResults(q) {
  const box = $('#results');
  if (!box) return;
  if (!q.trim()) {
    const rec = recentFoods();
    resultFoods = [];
    box.innerHTML = (S.meals.length ? `<h3>Saved meals</h3>${S.meals.map((m) => `<div class="food"><button class="n" style="text-align:left" data-meal2="${m.id}">${esc(m.name)}<small>${m.items.length} foods · ${Math.round(m.items.reduce((a, it) => a + nutrients(it.food, it.portion, it.qty)[K], 0))} cal</small></button><button class="small dim" data-delmeal="${m.id}" style="padding:6px">Remove</button><button class="plus" data-meal2="${m.id}">${ICON.plus}</button></div>`).join('')}` : '')
      + (rec.length ? `<h3>Recent</h3>${rec.map((it, i) => `<button class="food" data-recent="${i}"><div class="n">${esc(it.food.name)}<small>${esc(portionLabel(it.food, it.portion, it.qty))} · ${Math.round(it.n[K])} cal</small></div><span class="plus">${ICON.plus}</span></button>`).join('')}` : '')
      + (S.myFoods.length ? `<h3>My foods</h3>${S.myFoods.map((f) => { resultFoods.push(f); return foodRow(f, resultFoods.length - 1); }).join('')}` : '')
      + (!rec.length && !S.meals.length && !S.myFoods.length ? '<div class="none">Search for a food above, scan a barcode, or snap a photo of your plate.</div>' : '');
    return;
  }
  if (!DB) { box.innerHTML = '<div class="spin"></div>'; return; }
  resultFoods = search(q);
  const re = new RegExp('\\b(' + words(SYNONYMS[q.trim().toLowerCase()] || q).map((w) => singular(w).replace(/[^a-z0-9]/g, '')).filter(Boolean).join('|') + ')', 'gi');
  box.innerHTML = resultFoods.length
    ? resultFoods.map((f, i) => foodRow(f, i).replace(/(<div class="n">)([^<]*)/, (m, a, name) => a + name.replace(re, '<mark>$1</mark>'))).join('')
      + '<p class="more">Not what you want? Try fewer words, scan the package, or <button class="link" data-way="create">make your own food</button>.</p>'
    : `<div class="none">No foods match “${esc(q)}”.<br><br><button class="link" data-way="create">Create “${esc(q)}” as your own food</button> or <button class="link" data-way="quick">quick add calories</button></div>`;
}

// ------------------------------------------------------------------ Portion picker (add or edit)
function openPortion(food, { entry, portion = 0, qty = 1 } = {}) {
  food = structuredClone(food);
  if (entry) { portion = entry.portion; qty = entry.qty; }
  if (!food.portions.length) food.portions.push(['g', 1]);
  let meal = entry ? entry.meal : addMeal;
  const card = openSheet(`${head(entry ? 'Edit' : 'Add to ' + MEAL_NAME[meal])}
    <p class="fname">${esc(food.name)}</p><div class="dim small">${esc([food.brand, food.cat, food.mine ? 'My food' : food.src === 'off' ? 'Open Food Facts' : food.src === 'photo' ? 'Photo estimate' : food.src === 'quick' ? 'Quick add' : 'USDA'].filter(Boolean).join(' · '))}</div>
    <div class="amount">
      <label class="field">Amount<div class="stepper"><button data-step="-1" aria-label="Less">−</button><input id="qty" inputmode="decimal" value="${fmt(qty)}"><button data-step="1" aria-label="More">+</button></div></label>
      <label class="field">Serving<select id="portion">${food.portions.map((p, i) => `<option value="${i}" ${i === portion ? 'selected' : ''}>${esc(p[0])}${p[0] === 'g' || /\d\s?g\b|\d\s?g\)/.test(p[0]) ? '' : ` (${fmt(p[1])} g)`}</option>`).join('')}</select></label>
    </div>
    <div class="nut" id="nut"></div><p class="more" id="more"></p>
    ${entry ? `<label class="field" style="margin-top:12px">Meal<select id="meal">${MEALS.map(([m, n]) => `<option value="${m}" ${m === meal ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
    <button class="btn" id="go">${entry ? 'Save' : 'Add to ' + MEAL_NAME[meal]}</button>
    ${entry ? '<button class="btn danger" id="del">Remove from log</button>' : ''}`);
  const qEl = $('#qty', card), pEl = $('#portion', card);
  const read = () => ({ q: Math.max(0, parseFloat(qEl.value.replace(',', '.')) || 0), p: +pEl.value });
  const update = () => {
    const { q, p } = read();
    const n = nutrients(food, p, q);
    $('#nut', card).innerHTML = `<div class="kc"><b>${Math.round(n[K])}</b><span>calories</span></div><div class="pp"><b>${fmt(n[P])}</b><span>protein g</span></div><div class="cc"><b>${fmt(n[C])}</b><span>carbs g</span></div><div class="ff"><b>${fmt(n[F])}</b><span>fat g</span></div>`;
    $('#more', card).textContent = `${Math.round(grams(food, p, q))} g · fiber ${fmt(n[FIB])} g · sugar ${fmt(n[SUG])} g · sodium ${Math.round(n[NA])} mg`;
  };
  update();
  qEl.addEventListener('input', update);
  qEl.addEventListener('focus', () => qEl.select());
  pEl.addEventListener('change', () => {
    // Switching to grams keeps the same amount of food instead of "1 g".
    const old = read();
    const was = grams(food, portion, old.q);
    portion = old.p;
    if (food.portions[portion][0] === 'g') qEl.value = Math.round(was);
    else if (food.portions[pEl.dataset.prev ?? -1]?.[0] === 'g') qEl.value = 1;
    pEl.dataset.prev = portion;
    update();
  });
  pEl.dataset.prev = portion;
  card.addEventListener('click', (e) => {
    const st = e.target.closest('[data-step]');
    if (st) {
      const { q, p } = read();
      const unit = food.portions[p][0] === 'g' ? 10 : q < 1 || (q === 1 && +st.dataset.step < 0) ? 0.25 : 0.5;
      qEl.value = fmt(Math.max(0, Math.round((q + unit * st.dataset.step) / unit) * unit));
      update();
    }
  });
  if (entry) $('#meal', card).onchange = (e) => { meal = e.target.value; };
  $('#go', card).onclick = () => {
    const { q, p } = read();
    if (!q) { toast('Enter an amount'); return; }
    const d = dayData(day, true);
    const n = nutrients(food, p, q);
    if (entry) Object.assign(d.items.find((x) => x.id === entry.id), { portion: p, qty: q, meal, food, n });
    else d.items.push({ id: uid(), meal, food, portion: p, qty: q, n });
    save();
    closeSheet();
    toast(entry ? 'Saved' : `Added to ${MEAL_NAME[meal]} · ${Math.round(n[K])} cal`);
  };
  if (entry) $('#del', card).onclick = () => {
    const d = dayData(day, true);
    const i = d.items.findIndex((x) => x.id === entry.id);
    const [gone] = d.items.splice(i, 1);
    save(); closeSheet();
    toast('Removed', { label: 'Undo', run: () => { d.items.splice(i, 0, gone); save(); render(); } });
  };
}

// ------------------------------------------------------------------ Quick add & create food
function numField(id, label, val = '') {
  return `<label class="field">${label}<input id="${id}" inputmode="decimal" value="${val}" placeholder="0"></label>`;
}
const num = (card, id) => Math.max(0, parseFloat(($('#' + id, card)?.value || '').replace(',', '.')) || 0);
function openQuick() {
  const card = openSheet(`${head('Quick add')}<p class="dim small">For when you just know the numbers, like a restaurant menu or a package you don't want to scan.</p>
    <label class="field">What was it?<input id="qname" placeholder="e.g. Chipotle bowl"></label>
    <div class="goalgrid" style="margin-top:10px">${numField('qk', 'Calories')}${numField('qp', 'Protein g')}${numField('qc', 'Carbs g')}${numField('qf', 'Fat g')}</div>
    <button class="btn" id="go">Add to ${MEAL_NAME[addMeal]}</button>`);
  $('#go', card).onclick = () => {
    const kc = num(card, 'qk');
    if (!kc && !num(card, 'qp') && !num(card, 'qc') && !num(card, 'qf')) { toast('Enter calories or macros'); return; }
    // Stored "per 100 units" with one 100-unit serving, so the same math works as for real foods.
    const food = { key: 'q' + uid(), name: $('#qname', card).value.trim() || 'Quick add', src: 'quick', n: [kc, num(card, 'qp'), num(card, 'qc'), num(card, 'qf'), 0, 0, 0], portions: [['serving', 100]] };
    dayData(day, true).items.push({ id: uid(), meal: addMeal, food, portion: 0, qty: 1, n: nutrients(food, 0, 1) });
    save(); closeSheet(); toast(`Added ${Math.round(kc)} cal to ${MEAL_NAME[addMeal]}`);
  };
}
function openCreate(name = '', prefill) {
  const card = openSheet(`${head('New food')}<p class="dim small">Copy the numbers from the Nutrition Facts label. Saved to My foods for next time.</p>
    <label class="field">Name<input id="cname" value="${esc(prefill?.name || name)}"></label>
    <label class="field" style="margin-top:8px">Brand (optional)<input id="cbrand" value="${esc(prefill?.brand || '')}"></label>
    <div class="goalgrid" style="margin-top:8px"><label class="field">Serving size<input id="csrv" value="${esc(prefill?.serving || '1 serving')}"></label>${numField('cg', 'Grams per serving', prefill?.grams || '')}</div>
    <h2 style="font-size:15px">Per serving</h2>
    <div class="goalgrid">${numField('ck', 'Calories')}${numField('cp', 'Protein g')}${numField('cc', 'Carbs g')}${numField('cf', 'Fat g')}${numField('cfib', 'Fiber g')}${numField('csug', 'Sugar g')}${numField('cna', 'Sodium mg')}</div>
    <button class="btn" id="go">Save and add</button>`);
  $('#go', card).onclick = () => {
    const nm = $('#cname', card).value.trim();
    if (!nm) { toast('Give it a name'); return; }
    const g = num(card, 'cg') || 100;
    const per = ['ck', 'cp', 'cc', 'cf', 'cfib', 'csug', 'cna'].map((id) => num(card, id) * 100 / g);
    const food = { key: 'm' + uid(), name: nm, brand: $('#cbrand', card).value.trim(), mine: true, src: 'mine', n: per, portions: [[$('#csrv', card).value.trim() || '1 serving', g], ['g', 1]] };
    if (prefill?.barcode) { food.barcode = prefill.barcode; S.barcodes[prefill.barcode] = food; }
    S.myFoods.unshift(food);
    save();
    openPortion(food);
  };
}

// ------------------------------------------------------------------ Barcode scanning (Open Food Facts)
let scanStream = null, scanTimer = null;
function stopScan() { clearInterval(scanTimer); scanTimer = null; scanStream?.getTracks().forEach((t) => t.stop()); scanStream = null; }
async function detector() {
  if ('BarcodeDetector' in window) {
    try { const formats = await window.BarcodeDetector.getSupportedFormats(); if (formats.includes('ean_13')) return new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }); } catch (e) { /* use the bundled one */ }
  }
  if (!window.BarcodeDetectionAPI) {
    await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'vendor/barcode-detector.js'; s.onload = ok; s.onerror = bad; document.head.append(s); });
    window.BarcodeDetectionAPI.setZXingModuleOverrides({ locateFile: (path, prefix) => (path.endsWith('.wasm') ? new URL('vendor/zxing_reader.wasm', location.href).href : prefix + path) });
  }
  return new window.BarcodeDetectionAPI.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
}
async function openScan() {
  const card = openSheet(`${head('Scan a barcode')}<div class="cam"><video id="vid" playsinline muted></video><div class="aim"></div><div class="msg" id="cmsg">Starting camera…</div></div>
    <p class="dim small" style="margin-top:10px">Hold the barcode inside the box. Or type the numbers under it:</p>
    <div class="row2"><input id="code" inputmode="numeric" placeholder="e.g. 049000028911" style="padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--card)"><button class="btn" id="look" style="margin:0">Look up</button></div>`, { onClose: stopScan });
  $('#look', card).onclick = () => { const c = $('#code', card).value.replace(/\D/g, ''); if (c.length >= 8) lookup(c); else toast('Barcodes have 8 to 13 digits'); };
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
    const v = $('#vid', card);
    if (!v) { stopScan(); return; }
    v.srcObject = scanStream;
    await v.play();
    $('#cmsg', card).textContent = 'Looking for a barcode…';
    const det = await detector();
    let busy = false;
    scanTimer = setInterval(async () => {
      if (busy || !scanStream || v.readyState < 2) return;
      busy = true;
      try {
        const codes = await det.detect(v);
        const c = codes.find((x) => /^\d{8,14}$/.test(x.rawValue));
        if (c) { navigator.vibrate?.(60); stopScan(); lookup(c.rawValue); }
      } catch (e) { /* keep trying */ }
      busy = false;
    }, 250);
  } catch (err) {
    const m = $('#cmsg', card);
    if (m) m.textContent = err.name === 'NotAllowedError' ? 'Camera blocked. Allow it in Settings, or type the number below.' : 'No camera here. Type the number below.';
  }
}
function offFood(code, p) {
  const nm = p.nutriments || {};
  const v = (k) => +nm[k + '_100g'] || 0;
  let kcal = v('energy-kcal');
  if (!kcal && nm['energy_100g']) kcal = nm['energy_100g'] / 4.184;
  const portions = [];
  const ss = (p.serving_size || '').trim().replace(/^1\s*(portion|serving)s?\s*/i, '').replace(/^\((.*)\)$/, '$1');
  if (+p.serving_quantity > 0) portions.push([ss ? `1 serving (${ss})` : '1 serving', +p.serving_quantity]);
  portions.push(['g', 1]);
  return { key: 'b' + code, barcode: code, src: 'off', name: p.product_name || p.generic_name || 'Unnamed product', brand: (p.brands || '').split(',')[0].trim(),
    n: [Math.round(kcal), v('proteins'), v('carbohydrates'), v('fat'), v('fiber'), v('sugars'), v('sodium') * 1000], portions, noNutrition: !kcal && !v('proteins') && !v('carbohydrates') };
}
async function lookup(code) {
  if (S.barcodes[code]) { openPortion(S.barcodes[code]); return; }
  const card = openSheet(`${head('Looking it up')}<div class="spin"></div><p class="none">Checking barcode ${esc(code)} in Open Food Facts…</p>`);
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,generic_name,brands,nutriments,serving_size,serving_quantity`);
    const d = await r.json();
    if (d.status === 1 && d.product) {
      const food = offFood(code, d.product);
      if (food.noNutrition) { notFound(code, 'This product is listed, but without nutrition numbers.', food); return; }
      S.barcodes[code] = food; save();
      openPortion(food);
      return;
    }
    notFound(code, "This barcode isn't in Open Food Facts yet.");
  } catch (e) {
    if (card.isConnected) notFound(code, "Couldn't reach Open Food Facts. Check your connection.");
  }
}
function notFound(code, why, partial) {
  const card = openSheet(`${head('Not found')}<p>${esc(why)}</p><p class="dim small">You can type in the label once and Plate will remember this barcode.</p>
    <button class="btn" id="mk">Enter it from the label</button><button class="btn ghost" id="again">Scan again</button>`);
  $('#mk', card).onclick = () => openCreate('', { barcode: code, name: partial?.name || '', brand: partial?.brand || '' });
  $('#again', card).onclick = openScan;
}

// ------------------------------------------------------------------ Photo estimate (optional, with your own Claude API key)
function startPhoto() {
  if (!S.ai.key) {
    const card = openSheet(`${head('Photo estimates')}<p>Snap your plate and get a calorie estimate for each food. This uses Claude, an AI from Anthropic, and needs your own API key, which costs a fraction of a cent per photo.</p>
      <div class="note">Your photo goes straight from this phone to Anthropic, nowhere else. The key is saved only on this phone.</div>
      <p class="small dim">Get a key at console.anthropic.com → API keys, then paste it in Goals → Photo estimates.</p>
      <button class="btn" id="tome">Open Goals</button>`);
    $('#tome', card).onclick = () => { closeSheet(true); go('me'); setTimeout(() => $('#aikey')?.focus(), 100); };
    return;
  }
  const inp = $('#photo-input');
  inp.value = '';
  inp.onchange = () => { if (inp.files[0]) analyzePhoto(inp.files[0]); };
  inp.click();
}
async function shrink(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', 0.85);
}
const PHOTO_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' }, portion: { type: 'string' }, grams: { type: 'number' },
          calories: { type: 'number' }, protein_g: { type: 'number' }, carbs_g: { type: 'number' }, fat_g: { type: 'number' },
          confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
        },
        required: ['name', 'portion', 'grams', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'confidence'],
        additionalProperties: false,
      },
    },
    note: { type: 'string' },
  },
  required: ['items', 'note'],
  additionalProperties: false,
};
const PHOTO_PROMPT = `You estimate nutrition from a photo of food for a personal food log.
List each distinct food or drink you can see as its own item, with a plain name (e.g. "Grilled chicken breast", "White rice"), the visible portion in everyday words (e.g. "about 1 cup"), its estimated weight in grams, and calories, protein, carbs and fat for that portion.
Judge portion size from the plate, utensils and packaging. Include visible oils, sauces and dressings as their own items when they add real calories.
Set confidence to low when the food or amount is hard to tell from the photo.
If the photo shows no food, return no items and say so in note. Otherwise use note for one short tip about what would make the estimate more accurate, or leave it empty.`;
async function analyzePhoto(file, hint = '') {
  let dataUrl;
  try { dataUrl = await shrink(file); } catch (e) { toast("Couldn't read that photo"); return; }
  const card = openSheet(`${head('Photo estimate')}<img class="photo" src="${dataUrl}" alt=""><div id="pres"><div class="spin"></div><p class="none">Looking at your plate…</p></div>`, { full: false });
  try {
    const { Anthropic } = await import('./vendor/anthropic.js');
    const client = new Anthropic({ apiKey: S.ai.key, dangerouslyAllowBrowser: true });
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: PHOTO_SCHEMA } },
      system: PHOTO_PROMPT,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: dataUrl.split(',')[1] } },
        { type: 'text', text: hint ? `What it is, according to me: ${hint}` : 'Estimate the nutrition of this meal.' },
      ] }],
    });
    if (response.stop_reason === 'refusal') throw new Error("Claude wouldn't estimate this photo. Try another, or search instead.");
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    const out = JSON.parse(text);
    if (!card.isConnected) return;
    showGuesses(card, out, dataUrl, file);
  } catch (err) {
    if (!card.isConnected) return;
    const status = err?.status;
    const msg = status === 401 ? 'Your API key was not accepted. Check it in Goals → Photo estimates.'
      : status === 429 ? 'Too many requests right now. Wait a minute and try again.'
      : status === 400 && /credit/i.test(err.message) ? 'Your Anthropic account is out of credit. Add some at console.anthropic.com.'
      : err?.name === 'APIConnectionError' || err instanceof TypeError ? "Couldn't reach Anthropic. Check your connection."
      : err.message || 'Something went wrong.';
    $('#pres', card).innerHTML = `<div class="note warn">${esc(msg)}</div><button class="btn ghost" id="retry">Try again</button>`;
    $('#retry', card).onclick = () => analyzePhoto(file, hint);
  }
}
function showGuesses(card, out, dataUrl, file) {
  const items = out.items || [];
  const box = $('#pres', card);
  if (!items.length) {
    box.innerHTML = `<div class="note warn">${esc(out.note || 'No food found in this photo.')}</div><button class="btn ghost" data-close>Close</button>`;
    return;
  }
  const foods = items.map((it) => {
    const g = Math.max(1, it.grams || 100);
    return { key: 'p' + uid(), src: 'photo', name: it.name, n: [it.calories, it.protein_g, it.carbs_g, it.fat_g, 0, 0, 0].map((v) => (v || 0) * 100 / g), portions: [[it.portion || 'portion', g], ['g', 1]], conf: it.confidence };
  });
  const SCALE = [[0.5, '½×'], [0.75, '¾×'], [1, 'as shown'], [1.25, '1¼×'], [1.5, '1½×'], [2, '2×']];
  const row = (f, i) => {
    const kc = (q) => Math.round(f.n[K] * f.portions[0][1] * q / 100);
    return `<div class="guess"><input type="checkbox" checked data-i="${i}" aria-label="Include ${esc(f.name)}"><div class="n">${esc(f.name)}<span class="conf">${esc(f.conf)}</span><small>${esc(f.portions[0][0])} · ${Math.round(f.portions[0][1])} g · P ${fmt(f.n[P] * f.portions[0][1] / 100)} C ${fmt(f.n[C] * f.portions[0][1] / 100)} F ${fmt(f.n[F] * f.portions[0][1] / 100)}</small></div>
      <div style="text-align:right"><span class="k" id="gk${i}">${kc(1)}</span><br><select data-scale="${i}" aria-label="Amount" style="font-size:12.5px;border:1px solid var(--line);border-radius:8px;background:var(--card);margin-top:3px">${SCALE.map(([v, l]) => `<option value="${v}" ${v === 1 ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>`;
  };
  box.innerHTML = `<p class="small dim" style="margin:12px 0 0">Estimates. Untick anything that's wrong, or change how much you ate.</p>
    ${foods.map(row).join('')}
    ${out.note ? `<div class="note">${esc(out.note)}</div>` : ''}
    <label class="field" style="margin-top:10px">Not right? Tell it what it is<div class="row2" style="grid-template-columns:1fr auto"><input id="hint" placeholder="e.g. turkey chili, 1 bowl"><button class="btn ghost" id="redo" style="margin:0;padding:10px 14px">Redo</button></div></label>
    <button class="btn" id="addall">Add to ${MEAL_NAME[addMeal]}</button>`;
  const qtys = foods.map(() => 1);
  box.onchange = (e) => {
    const sel = e.target.closest('[data-scale]');
    if (!sel) return;
    const i = +sel.dataset.scale;
    qtys[i] = +sel.value;
    $('#gk' + i, box).textContent = Math.round(foods[i].n[K] * foods[i].portions[0][1] * qtys[i] / 100);
  };
  $('#redo', card).onclick = () => analyzePhoto(file, $('#hint', card).value.trim());
  $('#addall', card).onclick = () => {
    const d = dayData(day, true);
    let n = 0, kc = 0;
    $$('.guess input:checked', card).forEach((cb) => {
      const i = +cb.dataset.i, f = foods[i];
      const e = { id: uid(), meal: addMeal, food: f, portion: 0, qty: qtys[i], n: nutrients(f, 0, qtys[i]) };
      d.items.push(e); n++; kc += e.n[K];
    });
    if (!n) { toast('Tick at least one item'); return; }
    save(); closeSheet(); toast(`Added ${n} item${n > 1 ? 's' : ''} · ${Math.round(kc)} cal`);
  };
}

// ------------------------------------------------------------------ Progress
let range = 7;
function renderProgress() {
  const days = Array.from({ length: range }, (_, i) => addDays(today(), i - range + 1));
  const kc = days.map((d) => sum(dayData(d).items)[K]);
  const logged = days.filter((d) => dayData(d).items.length);
  const avg = logged.length ? Math.round(logged.reduce((a, d) => a + sum(dayData(d).items)[K], 0) / logged.length) : 0;
  const avgP = logged.length ? Math.round(logged.reduce((a, d) => a + sum(dayData(d).items)[P], 0) / logged.length) : 0;
  let streak = 0;
  // Days in a row with something logged, counting back from today (or from yesterday if today is still empty).
  for (let d = dayData(today()).items.length ? today() : addDays(today(), -1); dayData(d).items.length && streak < 3650; d = addDays(d, -1)) streak++;
  // calories chart
  const W = 340, H = 170, top = 12, bottom = 22, gl = S.goals.kcal;
  const max = Math.max(gl * 1.25, ...kc) || 1;
  const bw = (W - 10) / range;
  const y = (v) => top + (H - top - bottom) * (1 - v / max);
  const bars = kc.map((v, i) => `<rect x="${5 + i * bw + bw * 0.18}" y="${y(v)}" width="${bw * 0.64}" height="${H - bottom - y(v)}" rx="${Math.min(4, bw * 0.2)}" fill="${v > gl * 1.05 ? 'var(--red)' : 'var(--green)'}" opacity="${days[i] === today() ? 1 : 0.8}"/>`).join('');
  const labels = days.map((d, i) => (range === 7 || i % 5 === 4 || i === range - 1) ? `<text x="${5 + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${range === 7 ? fromIso(d).toLocaleDateString(undefined, { weekday: 'narrow' }) : fromIso(d).getDate()}</text>` : '').join('');
  // weight chart
  const ws = [...S.weights].sort((a, b) => (a.d < b.d ? -1 : 1));
  const lastW = ws[ws.length - 1];
  let wchart = '<p class="none">Log your weight now and then to see your trend here.</p>';
  if (ws.length >= 2) {
    const t0 = fromIso(ws[0].d).getTime(), t1 = fromIso(lastW.d).getTime() || t0 + 1;
    const lo = Math.min(...ws.map((w) => w.lb)) - 2, hi = Math.max(...ws.map((w) => w.lb)) + 2;
    const px = (w) => 10 + (W - 20) * ((fromIso(w.d).getTime() - t0) / Math.max(1, t1 - t0));
    const py = (w) => 10 + (130 - 20) * (1 - (w.lb - lo) / (hi - lo));
    wchart = `<svg viewBox="0 0 ${W} 140"><polyline points="${ws.map((w) => `${px(w)},${py(w)}`).join(' ')}" fill="none" stroke="var(--f)" stroke-width="2.5"/>${ws.map((w) => `<circle cx="${px(w)}" cy="${py(w)}" r="3.5" fill="var(--f)"/>`).join('')}
      <text x="10" y="138">${fromIso(ws[0].d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</text><text x="${W - 10}" y="138" text-anchor="end">${fromIso(lastW.d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</text></svg>`;
  }
  const change = ws.length >= 2 ? Math.round((lastW.lb - ws[0].lb) * 10) / 10 : null;
  $('#view-progress').innerHTML = `<h1>Progress</h1>
    <div class="stats"><div class="stat"><b>${avg.toLocaleString()}</b><span>avg calories</span></div><div class="stat"><b>${avgP}</b><span>avg protein g</span></div><div class="stat"><b>${streak}</b><span>day streak</span></div></div>
    <div class="h2row"><h2>Calories</h2><div class="seg"><button data-range="7" class="${range === 7 ? 'on' : ''}">Week</button><button data-range="30" class="${range === 30 ? 'on' : ''}">Month</button></div></div>
    <div class="card chart"><svg viewBox="0 0 ${W} ${H}"><line x1="0" x2="${W}" y1="${y(gl)}" y2="${y(gl)}" stroke="var(--faint)" stroke-dasharray="4 4"/><text x="${W - 2}" y="${y(gl) - 4}" text-anchor="end">goal ${gl.toLocaleString()}</text>${bars}${labels}</svg>
      <p class="small dim" style="margin:6px 0 0">${logged.length} of ${range} days logged${logged.length ? ` · ${logged.filter((d) => Math.abs(sum(dayData(d).items)[K] - gl) <= gl * 0.1).length} within 10% of your goal` : ''}</p></div>
    <div class="h2row"><h2>Weight</h2><button class="link" id="logw">+ Log weight</button></div>
    <div class="card chart">${lastW ? `<p style="margin:0 0 6px"><b style="font:700 22px var(--round)">${lastW.lb} lb</b> <span class="dim small">on ${fromIso(lastW.d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${change !== null ? ` · ${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change)} lb since ${fromIso(ws[0].d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}</span></p>` : ''}${wchart}
      ${ws.length ? `<div class="wlist">${ws.slice(-5).reverse().map((w) => `<div><span>${fromIso(w.d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span><span>${w.lb} lb <button class="small dim" data-delw="${w.d}">✕</button></span></div>`).join('')}</div>` : ''}</div>`;
}
$('#view-progress').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.range) { range = +b.dataset.range; renderProgress(); }
  if (b.dataset.delw) { S.weights = S.weights.filter((w) => w.d !== b.dataset.delw); save(); renderProgress(); }
  if (b.id === 'logw') {
    const last = [...S.weights].sort((a, b2) => (a.d < b2.d ? -1 : 1)).pop();
    const card = openSheet(`${head('Log weight')}<div class="goalgrid"><label class="field">Weight (lb)<input id="wlb" inputmode="decimal" value="${last ? last.lb : S.profile.lb}"></label><label class="field">Date<input id="wd" type="date" value="${today()}" max="${today()}"></label></div><button class="btn" id="go">Save</button>`);
    $('#go', card).onclick = () => {
      const lb = parseFloat($('#wlb', card).value);
      if (!(lb > 40 && lb < 800)) { toast('Enter your weight in pounds'); return; }
      const d = $('#wd', card).value || today();
      S.weights = S.weights.filter((w) => w.d !== d).concat({ d, lb: Math.round(lb * 10) / 10 });
      if (d === today()) S.profile.lb = Math.round(lb);
      save(); closeSheet();
    };
  }
});

// ------------------------------------------------------------------ Goals & settings
function suggestGoals(pr) {
  const kg = pr.lb * 0.4536, cm = (pr.ft * 12 + pr.inch) * 2.54;
  const bmr = 10 * kg + 6.25 * cm - 5 * pr.age + (pr.sex === 'male' ? 5 : -161); // Mifflin-St Jeor
  const tdee = bmr * pr.activity;
  const delta = pr.goal === 'lose' ? -500 * pr.pace : pr.goal === 'gain' ? 250 * pr.pace : 0;
  const kcal = Math.round(Math.max(pr.sex === 'male' ? 1500 : 1200, tdee + delta) / 10) * 10;
  const p = Math.round(Math.min(pr.lb, 220) * (pr.goal === 'maintain' ? 0.7 : 0.8));
  const f = Math.round(kcal * 0.3 / 9);
  const c = Math.max(50, Math.round((kcal - p * 4 - f * 9) / 4));
  return { kcal, p, c, f, tdee: Math.round(tdee) };
}
function renderMe() {
  const pr = S.profile, g = S.goals;
  const sug = suggestGoals(pr);
  const opt = (v, cur, label) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${label}</option>`;
  $('#view-me').innerHTML = `<h1>Goals</h1>
    <div class="card"><div class="goalgrid">
      <label class="field">Calories a day<input data-goal="kcal" inputmode="numeric" value="${g.kcal}"></label>
      <label class="field">Protein g<input data-goal="p" inputmode="numeric" value="${g.p}"></label>
      <label class="field">Carbs g<input data-goal="c" inputmode="numeric" value="${g.c}"></label>
      <label class="field">Fat g<input data-goal="f" inputmode="numeric" value="${g.f}"></label>
      <label class="field">Water cups (8 oz)<input data-goal="water" inputmode="numeric" value="${g.water}"></label>
    </div></div>
    <h2>Work it out for me</h2>
    <div class="card">
      <div class="set"><span class="l">Sex</span><select data-pr="sex">${opt('male', pr.sex, 'Male')}${opt('female', pr.sex, 'Female')}</select></div>
      <div class="set"><span class="l">Age</span><input data-pr="age" inputmode="numeric" value="${pr.age}"></div>
      <div class="set"><span class="l">Height</span><span><input data-pr="ft" inputmode="numeric" value="${pr.ft}" style="width:50px"> ft <input data-pr="inch" inputmode="numeric" value="${pr.inch}" style="width:50px"> in</span></div>
      <div class="set"><span class="l">Weight (lb)</span><input data-pr="lb" inputmode="numeric" value="${pr.lb}"></div>
      <div class="set"><span class="l">Activity</span><select data-pr="activity">${opt(1.2, pr.activity, 'Mostly sitting')}${opt(1.375, pr.activity, 'Light (1–3 workouts a week)')}${opt(1.55, pr.activity, 'Active (3–5 a week)')}${opt(1.725, pr.activity, 'Very active (6–7 a week)')}</select></div>
      <div class="set"><span class="l">Goal</span><select data-pr="goal">${opt('lose', pr.goal, 'Lose weight')}${opt('maintain', pr.goal, 'Stay the same')}${opt('gain', pr.goal, 'Gain (build muscle)')}</select></div>
      ${pr.goal === 'lose' ? `<div class="set"><span class="l">Pace</span><select data-pr="pace">${opt(0.5, pr.pace, '½ lb a week')}${opt(1, pr.pace, '1 lb a week')}${opt(1.5, pr.pace, '1½ lb a week')}${opt(2, pr.pace, '2 lb a week')}</select></div>` : ''}
      <p class="small dim">You burn about <b>${sug.tdee.toLocaleString()}</b> calories a day. Suggested: <b>${sug.kcal.toLocaleString()} cal</b>, ${sug.p} g protein, ${sug.c} g carbs, ${sug.f} g fat.</p>
      <button class="btn" id="usesug">Use these goals</button>
      <p class="small dim" style="margin-bottom:0">An estimate from the Mifflin–St Jeor formula, not medical advice. Adjust after a few weeks based on your weight trend.</p>
    </div>
    <h2>Photo estimates</h2>
    <div class="card"><p class="small dim" style="margin-top:0">Optional. Lets the Photo button estimate a meal with Claude using your own Anthropic API key (console.anthropic.com). The key stays on this phone.</p>
      <label class="field">API key<input id="aikey" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(S.ai.key)}"></label>
      ${S.ai.key ? '<button class="link small" id="aiclear" style="margin-top:8px">Remove key</button>' : ''}</div>
    <h2>Your data</h2>
    <div class="card"><p class="small dim" style="margin-top:0">Everything is stored only on this phone. Save a backup now and then, especially before clearing Safari data.</p>
      <div class="row2"><button class="btn ghost" id="export">Save backup</button><button class="btn ghost" id="import">Restore backup</button></div>
      <p class="small dim">${Object.values(S.days).filter((d) => d.items.length).length} days logged · ${S.myFoods.length} of your own foods · ${S.meals.length} saved meals</p>
      <p class="small dim" style="margin-bottom:0">Food data: USDA FoodData Central and Open Food Facts.</p></div>`;
}
// Saves everything except the API key, which stays on this phone.
function shareLog() {
  const { ai, ...log } = S;
  const file = new File([JSON.stringify(log)], `plate-backup-${today()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) navigator.share({ files: [file], title: 'Plate backup' }).catch((err) => { if (err.name !== 'AbortError') toast(`Couldn't share it: ${err.message}`); });
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
}
$('#view-me').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.goal) { const v = Math.round(+t.value); if (v > 0) { S.goals[t.dataset.goal] = v; S.goals.set = true; save(); toast('Goal saved'); } else t.value = S.goals[t.dataset.goal]; }
  if (t.dataset.pr) { S.profile[t.dataset.pr] = t.tagName === 'SELECT' && t.dataset.pr !== 'activity' && t.dataset.pr !== 'pace' ? t.value : +t.value || S.profile[t.dataset.pr]; save(); renderMe(); }
  if (t.id === 'aikey') { S.ai.key = t.value.trim(); save(); toast(S.ai.key ? 'Key saved on this phone' : 'Key removed'); renderMe(); }
});
$('#view-me').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'usesug') { const s = suggestGoals(S.profile); Object.assign(S.goals, { kcal: s.kcal, p: s.p, c: s.c, f: s.f, set: true }); save(); renderMe(); toast('Goals updated'); }
  if (b.id === 'aiclear') { S.ai.key = ''; save(); renderMe(); }
  if (b.id === 'export') shareLog();
  if (b.id === 'import') {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.onchange = async () => {
      try {
        const data = JSON.parse(await inp.files[0].text());
        if (!data || !data.v || !data.days) throw new Error();
        if (!confirm('Replace everything in Plate with this backup?')) return;
        localStorage.setItem(STORE, JSON.stringify({ ...data, ai: S.ai.key ? S.ai : data.ai })); // backups no longer hold the API key
        S = load(); render(); toast('Backup restored');
      } catch (err) { toast("That file isn't a Plate backup"); }
    };
    inp.click();
  }
});

// ------------------------------------------------------------------ navigation & start
function go(tab) {
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + tab));
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('#fab').hidden = tab === 'me';
  scrollTo(0, 0);
  render();
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); });
$('#fab').addEventListener('click', () => { if (!$('#view-today').classList.contains('active')) go('today'); openAdd(day === today() ? defaultMeal() : 'dinner'); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && day !== today() && day === addDays(today(), -1)) { day = today(); render(); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

render();
loadDB(); // warm the food list in the background
if ('serviceWorker' in navigator && !location.search.includes('nosw') && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
window.Plate = { get S() { return S; }, analyzePhoto, lookup, search, loadDB, suggestGoals, offFood, nutrients, openPortion, showGuesses, go, setDay: (d) => { day = d; render(); } };
