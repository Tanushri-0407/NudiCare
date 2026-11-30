// NudiCare: voice-first visit log for ASHA workers. No keys, no backend.
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = t => String(t).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const KEY = 'nudicare.v1';
let LANG = 'kn-IN';
const say = (kn, en) => LANG === 'kn-IN' ? kn : en;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const YES = /houdu|haudu|yes|ಹೌದು|haan/i, NO = /illa|\bno\b|ಇಲ್ಲ|beda/i;

function iso(d) { const x = new Date(); x.setDate(x.getDate() + d); return x.toLocaleDateString('en-CA'); }

let db = { logs: [], drafts: [], follow: [
  { id: 1, name: 'ಲಕ್ಷ್ಮಿ', reason: 'Newborn weight check', due: iso(0), done: false },
  { id: 2, name: 'ಮೀನಾ', reason: 'Immunization due', due: iso(-1), done: false },
  { id: 3, name: 'ಸವಿತಾ', reason: 'Antenatal check-up', due: iso(1), done: false } ] };
try { const s = localStorage.getItem(KEY); if (s) db = JSON.parse(s); } catch (e) { /* storage blocked: stay in memory */ }
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} }

let fails = 0, rec = null;

function setStatus(t) { $('#status').textContent = t; }
function step(n) { [1, 2, 3].forEach(i => $('#s' + i).classList.toggle('on', i === n)); }

function speak(t) {
  return new Promise(res => {
    if (!('speechSynthesis' in window)) return res();
    const u = new SpeechSynthesisUtterance(t);
    u.lang = LANG; u.onend = u.onerror = res;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  });
}

function listen() {
  return new Promise((res, rej) => {
    if (!SR) return rej('no-speech-api');
    const r = new SR(); let got = false;
    r.lang = LANG; r.interimResults = false;
    r.onresult = e => { got = true; res({ text: e.results[0][0].transcript, conf: e.results[0][0].confidence }); };
    r.onerror = e => rej(e.error);
    r.onend = () => { if (!got) rej('no-speech'); };
    r.start();
  });
}

// Rule-based extraction: Chrome returns Kannada script, so both scripts and English words are matched.
const KN_NUM = { 'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5, 'ಆರು': 6, 'ಏಳು': 7, 'ಎಂಟು': 8, 'ಒಂಬತ್ತು': 9, 'ಹತ್ತು': 10 };
const GREET = /^(hello|hi|hey|namaskara|namaste|ಹಲೋ|ನಮಸ್ಕಾರ|ಹಾಯ್)$/i;
const MONTHS = new RegExp('(\\d+|' + Object.keys(KN_NUM).join('|') + ')\\s*(?:tingalu|ತಿಂಗಳು|month)');

function findName(t) {
  const clean = w => (w || '').replace(/[,.]/g, '');
  let m = t.match(/(?:hesaru|hesru|hesar|name is|ಹೆಸರು)\s+(\S+)/i);
  if (m) return clean(m[1]);
  m = t.match(/^\s*(\S+?)\s+(?:avrige|avarige|avara|avaru|ಅವರಿಗೆ|ಅವರ)(?:\s|$)/i);
  if (m) return clean(m[1]);
  return clean(t.split(/\s+/).filter(w => !GREET.test(clean(w)))[0]);
}

function extract(t) {
  const L = t.toLowerCase(), obs = [];
  const name = findName(t);
  const mo = L.match(MONTHS);
  const preg = /pregnan|garbh|ಗರ್ಭ|ಪ್ರೆಗ್ನ|ಪ್ರೆಗ್ನೆನ್ಸಿ/.test(L);
  if (preg) obs.push(mo ? (KN_NUM[mo[1]] || mo[1]) + ' months pregnant' : 'pregnant');
  else if (mo) obs.push((KN_NUM[mo[1]] || mo[1]) + ' months');
  if (/swelling|ubbu|ಊತ|ಬಾವು|ಉಬ್ಬ|ಸ್ವೆಲ್ಲಿಂಗ್/.test(L)) obs.push(/kaal|ಕಾಲು|ಕಾಲಿ|ಕಾಲ್|foot|feet/.test(L) ? 'foot swelling' : 'swelling');
  if (/\bbp\b|ಬಿಪಿ|ರಕ್ತದೊತ್ತಡ/.test(L)) obs.push('BP mentioned');
  if (/fever|jwara|ಜ್ವರ/.test(L)) obs.push('fever');
  const w = L.match(/(\d+(?:\.\d+)?)\s*(?:kg|kilo|ಕೆಜಿ|ಕಿಲೋ)/);
  if (w) obs.push('weight ' + w[1] + ' kg');
  const vac = /vaccin|injection|immuni|ಲಸಿಕೆ|ಇಂಜೆಕ್ಷನ್|ವ್ಯಾಕ್ಸಿ/.test(L);
  if (vac) obs.push('vaccine');
  const missed = /miss|baralilla|aagilla|ಬಂದಿಲ್ಲ|ಆಗಿಲ್ಲ|ಮಿಸ್|ತಪ್ಪಿ/.test(L);
  if (missed) obs.push(/check-?up|ಚೆಕ್|ಚೇಕ|ತಪಾಸಣೆ/.test(L) ? 'missed last check-up' : 'missed follow-up');
  const baby = /baby|magu|ಮಗು|newborn|ನವಜಾತ/.test(L);
  const post = /postnatal|delivery|prasava|ಪ್ರಸವ|ಹೆರಿಗೆ|ಡೆಲಿವರಿ/.test(L);
  if (post) obs.push('recent delivery');
  const cat = vac ? 'immunization' : (w || baby) ? 'newborn' : post ? 'postnatal' : preg ? 'antenatal' : 'general_followup';
  const day = /ivattu|today|ಇವತ್ತು|ಇಂದು/.test(L) ? 0 : /eradu dina|2 days|ಎರಡು ದಿನ/.test(L) ? 2 : 1;
  // No keyword matched: keep her own words instead of dropping them, and ask her to check.
  const freeText = !obs.length && t.trim().length > 0;
  if (freeText) obs.push(t.trim());
  return { person_name: name, visit_category: cat, observations: obs, missed_followup: missed,
           reminder_date: iso(day), raw: t, freeText, uncertain: !name || freeText };
}

async function handle(text, conf) {
  fails = 0; step(2); setStatus('Extracting...');
  rec = extract(text);
  if (typeof conf === 'number' && conf > 0 && conf < 0.5) rec.uncertain = true;
  renderCard(); step(3);
  setStatus(rec.uncertain ? 'Check the highlighted field, then confirm.' : 'Say houdu to save, or illa to fix. You can also edit the card.');
  const o = rec.observations.join(', ');
  await speak(rec.person_name + ', ' + o + '. ' + say('ಸರಿಯೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ', 'Is this correct? Say yes or no.'));
  if (rec.uncertain || !rec) return;
  try {
    const a = await listen();
    if (YES.test(a.text)) commit(); else if (NO.test(a.text)) setStatus('Okay. Fix anything on the card then tap Save, or tap Speak Log to say it again.');
  } catch (e) { /* user can tap the buttons instead */ }
}

const CAT = { antenatal: 'Pregnancy care', postnatal: 'After delivery', newborn: 'Newborn', immunization: 'Vaccination', general_followup: 'Other illness / follow-up' };
const OBS_OPTS = ['pregnant', 'foot swelling', 'swelling', 'BP mentioned', 'fever', 'vaccine', 'missed last check-up', 'missed follow-up', 'recent delivery'];

// Every field on the card can be corrected before saving.
function renderCard() {
  const c = $('#card'); c.hidden = false;
  const heard = rec.freeText ? [] : rec.observations;
  const opts = [...new Set(OBS_OPTS.concat(heard))];
  c.innerHTML = '<b>Visit Log Card</b><label>What I heard</label><div>' + esc(rec.raw) + '</div>' +
    '<label for="nm">Person name</label><input id="nm" class="' + (rec.person_name ? '' : 'warn') + '" value="' + esc(rec.person_name) + '">' +
    '<label for="cat">Category</label><select id="cat">' + Object.keys(CAT).map(k => '<option value="' + k + '"' + (k === rec.visit_category ? ' selected' : '') + '>' + CAT[k] + '</option>').join('') + '</select>' +
    '<label>Observations (tick what is right)</label><div class="chips">' + opts.map(o => '<label class="chip"><input type="checkbox" class="ob" value="' + esc(o) + '"' + (heard.includes(o) ? ' checked' : '') + '> ' + esc(o) + '</label>').join('') + '</div>' +
    (rec.freeText ? '<div class="warn">No keywords found. Your words are in the note below. Tick the right options.</div>' : '') +
    '<label for="note">Note (optional)</label><input id="note" value="' + (rec.freeText ? esc(rec.raw) : '') + '">' +
    '<label class="chip" style="margin-top:.6rem"><input type="checkbox" id="mf"' + (rec.missed_followup ? ' checked' : '') + '> Missed follow-up</label> ' +
    '<label class="chip"><input type="checkbox" id="rm"' + (rec.missed_followup ? ' checked' : '') + '> Set a reminder</label>' +
    '<label for="rd">Reminder date</label><input id="rd" type="date" value="' + rec.reminder_date + '">' +
    '<div class="row"><button id="save">Save</button><button id="again" class="ghost">Speak again</button></div>';
  $('#save').onclick = commit;
  $('#again').onclick = () => { $('#card').hidden = true; rec = null; $('#mic').click(); };
}

// Every confirmed visit goes to Logs. The reminder switch also adds it to Reminders.
function commit() {
  if (!rec) return;
  const obs = $$('.ob:checked').map(x => x.value);
  const note = $('#note').value.trim();
  if (note) obs.push(note);
  const name = $('#nm').value.trim();
  if (!name || !obs.length) { setStatus('Add a name and tick at least one observation or write a note.'); return; }
  const remind = $('#rm').checked;
  const log = { id: Date.now(), person_name: name, visit_category: $('#cat').value, observations: obs,
    missed_followup: $('#mf').checked, reminder_date: remind ? ($('#rd').value || iso(1)) : null,
    raw: rec.raw, at: new Date().toISOString(), pending_sync: !navigator.onLine };
  db.logs.unshift(log);
  if (remind) db.follow.unshift({ id: log.id, name, reason: obs[0], due: log.reminder_date, done: false });
  save(); $('#card').hidden = true; step(0); rec = null;
  setStatus('Saved' + (remind ? ' with reminder for ' + log.reminder_date : '') + (navigator.onLine ? '.' : ' on phone. Will sync when online.'));
  speak(say('ಸೇವ್ ಆಯಿತು', 'Saved')); renderAll();
}

function fail(reason, text) {
  fails++;
  if (fails >= 2) {
    fails = 0; step(0);
    db.drafts.unshift({ id: Date.now(), raw: text || '(no text captured)', at: new Date().toISOString() });
    save(); renderAll(); setStatus('Could not understand twice. Saved as a draft: Review later.');
  } else {
    setStatus('Could not hear clearly (' + reason + '). Move closer and tap again.');
    speak(say('ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ', 'Please say that again'));
  }
}

$('#mic').onclick = async () => {
  const b = $('#mic'); b.classList.add('live'); step(1); setStatus('Listening...');
  try { const r = await listen(); b.classList.remove('live'); await handle(r.text, r.conf); }
  catch (e) { b.classList.remove('live'); step(0); fail(String(e)); }
};
$('#useText').onclick = () => { const t = $('#typed').value.trim(); if (t) handle(t, 1); };
$('#sample').onclick = () => { $('#typed').value = 'Savita avrige 7 tingalu pregnancy, kaali alli swelling ide, last check-up miss aagide'; };

function label(d) { return d < iso(0) ? 'overdue' : d === iso(0) ? 'due today' : 'due ' + d; }
function due() { return db.follow.filter(f => !f.done).sort((a, b) => a.due.localeCompare(b.due)); }

function followItem(f, buttons) {
  const cls = f.due < iso(0) ? 'over' : f.due === iso(0) ? 'today' : '';
  return '<li class="' + cls + '"><b>' + esc(f.name) + '</b><small>' + esc(f.reason) + ' - ' + label(f.due) + '</small>' +
    (buttons ? '<div class="row"><button data-done="' + f.id + '">Done</button><button class="ghost" data-snz="' + f.id + '">Snooze tomorrow</button></div>' : '') + '</li>';
}

function renderAll() {
  const d = due();
  $('#homeDue').innerHTML = d.filter(f => f.due <= iso(0)).map(f => followItem(f, false)).join('') || '<li class="empty">Nothing due today.</li>';
  $('#followList').innerHTML = d.map(f => followItem(f, true)).join('') || '<li class="empty">All follow-ups done.</li>';
  const when = l => new Date(l.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  $('#logList').innerHTML = db.logs.map(l => '<li><b>' + esc(l.person_name) + '</b> <span class="tag">' + esc(CAT[l.visit_category] || l.visit_category) + '</span>' +
    (l.pending_sync ? ' <span class="tag">pending_sync</span>' : '') + '<small>' + esc(l.observations.join(', ')) + '</small>' +
    '<small>Saved ' + when(l) + (l.reminder_date ? ' | reminder ' + l.reminder_date : '') + '</small></li>').join('') || '<li class="empty">No logs yet. Tap Speak Log on Home.</li>';
  $('#draftList').innerHTML = db.drafts.map(x => '<li>' + esc(x.raw) + '<div class="row"><button data-use="' + x.id + '">Review</button><button class="ghost" data-del="' + x.id + '">Delete</button></div></li>').join('') || '<li class="empty">No drafts.</li>';
}

document.addEventListener('click', e => {
  const t = e.target.dataset || {};
  if (t.done) { db.follow.find(f => f.id == t.done).done = true; }
  else if (t.snz) { db.follow.find(f => f.id == t.snz).due = iso(1); }
  else if (t.del) { db.drafts = db.drafts.filter(x => x.id != t.del); }
  else if (t.use) { const x = db.drafts.find(x => x.id == t.use); db.drafts = db.drafts.filter(y => y.id != x.id); show('home'); $('#typed').value = x.raw; handle(x.raw, 1); }
  else if (t.v) { show(t.v); return; } else return;
  save(); renderAll();
});

function show(v) {
  $$('.view').forEach(s => s.classList.toggle('on', s.id === v));
  $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
}

// Voice commands for reminders: after each item she can say "done" or "snooze".
const DONE = /done|aayitu|ಆಯಿತು|mugidu|ಮುಗಿದಿದೆ/i, SNOOZE = /snooze|naale|ನಾಳೆ|later/i;

async function askCommand(f) {
  try {
    const a = await listen();
    if (DONE.test(a.text)) { f.done = true; setStatus(f.name + ' marked done.'); }
    else if (SNOOZE.test(a.text)) { f.due = iso(1); setStatus(f.name + ' snoozed to tomorrow.'); }
    else setStatus('No command heard for ' + f.name + '. Use the buttons.');
  } catch (e) {
    setStatus('No command heard for ' + f.name + '. Use the buttons.');
  }
  save(); renderAll();
}

$('#readAloud').onclick = async () => {
  const d = due();
  if (!d.length) { speak(say('ಯಾವುದೇ ಫಾಲೋ ಅಪ್ ಬಾಕಿ ಇಲ್ಲ', 'No follow-ups pending')); return; }
  for (const f of d) {
    await speak(f.name + ', ' + f.reason + ', ' + label(f.due));
    await askCommand(f);
  }
};

// Export logs as a CSV file so a supervisor can open them in a spreadsheet.
function toCsv() {
  const head = ['person_name', 'category', 'observations', 'missed_followup', 'reminder_date', 'saved_date', 'saved_time'];
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const rows = db.logs.map(l => {
    const d = new Date(l.at);
    return [l.person_name, CAT[l.visit_category] || l.visit_category, l.observations.join('; '), l.missed_followup, l.reminder_date,
      d.toLocaleDateString('en-CA'), d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })].map(q).join(',');
  });
  return '\ufeff' + [head.join(',')].concat(rows).join('\n'); // BOM so Excel reads Kannada correctly
}

$('#exportCsv').onclick = () => {
  if (!db.logs.length) { setStatus('No logs to export yet.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([toCsv()], { type: 'text/csv;charset=utf-8' }));
  a.download = 'nudicare-logs.csv';
  a.click();
};

// Space bar starts Speak Log on desktop, handy for demos.
document.addEventListener('keydown', e => {
  if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); $('#mic').click(); }
});

function net() { const b = $('#sync'); b.textContent = navigator.onLine ? 'online' : 'offline: saving on phone'; b.classList.toggle('off', !navigator.onLine); }
window.addEventListener('online', () => { db.logs.forEach(l => l.pending_sync = false); save(); net(); renderAll(); });
window.addEventListener('offline', net);
if (!SR) setStatus('This browser has no speech input. Use Chrome, or type below.');
net(); renderAll();

// Speech language selector: Kannada script for Kannada, plain text for English or Hindi.
$('#lang').onchange = e => { LANG = e.target.value; setStatus('Speech language: ' + e.target.selectedOptions[0].text); };

// Clears saved demo data so a recording starts clean.
$('#reset').onclick = () => { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); };
