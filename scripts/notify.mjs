// Sends phone notifications for Us two. Runs every ~10 minutes on GitHub Actions.
// - New love notes: tells the other person.
// - Once a day after 9:00 (Kyiv): reminders 7 days, 1 day and on the day of
//   birthdays, anniversaries, trips, milestones, and plans with a date.
// Needs the FIREBASE_SERVICE_ACCOUNT repository secret (service account JSON).
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

const SITE = 'https://egocogitio314-prog.github.io/us-two/';
const TZ = 'Europe/Kyiv';
const DAY = 864e5;

const raw = process.env.FIREBASE_SERVICE_ACCOUNT || '';
const TEST = process.env.TEST === 'true';
if (!raw.trim()) {
  if (TEST) { console.error('FIREBASE_SERVICE_ACCOUNT secret is missing.'); process.exit(1); }
  console.log('No FIREBASE_SERVICE_ACCOUNT secret yet: nothing to do.'); process.exit(0);
}
initializeApp({ credential: cert(JSON.parse(raw)) });
const db = getFirestore();
const fcm = getMessaging();

// Today's date and hour in Kyiv.
const P = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
  .formatToParts(new Date()).map(p => [p.type, p.value]));
const todayStr = `${P.year}-${P.month}-${P.day}`;
const hour = Number(P.hour);
const today = new Date(Date.UTC(+P.year, +P.month - 1, +P.day));
const parse = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3])) : null; };
const daysTo = d => Math.round((d - today) / DAY);
function nextOf(it) {
  const d = parse(it.date); if (!d) return null;
  if (!it.yearly) return { days: daysTo(d), years: null };
  let n = new Date(Date.UTC(today.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  if (n < today) n = new Date(Date.UTC(today.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate()));
  return { days: daysTo(n), years: n.getUTCFullYear() - d.getUTCFullYear() };
}
function nextMilestone(since) {
  const d = since, c = [
    [new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 100)), '100 days together'],
    [new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 6, d.getUTCDate())), 'Half a year together'],
  ];
  for (let y = 1; y <= 80; y++) {
    const at = new Date(Date.UTC(d.getUTCFullYear() + y, d.getUTCMonth(), d.getUTCDate()));
    if (at >= today) { c.push([at, y === 1 ? '1 year together' : `${y} years together`]); break; }
  }
  return c.map(([at, title]) => ({ title, days: daysTo(at) })).filter(x => x.days >= 0).sort((a, b) => a.days - b.days)[0] || null;
}
const trunc = (s, n = 120) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

const tokens = (await db.collection('tokens').get()).docs.map(d => ({ token: d.id, uid: d.data().uid, ua: d.data().ua || '' }));
// Coarse device list only (the Actions log is public): e.g. "Windows · Chrome".
const kindOf = ua => `${/iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : 'Other'} · ${/Edg\//.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Browser'}`;
console.log('Devices:', tokens.map(t => kindOf(t.ua)).join(', ') || 'none');
if (!tokens.length) { console.log('No devices have notifications on.'); process.exit(TEST ? 1 : 0); }
const people = Object.fromEntries((await db.collection('people').get()).docs.map(d => [d.id, d.data()]));
const nameOf = id => (people[id] && people[id].name) || 'your love';

const metaRef = db.doc('meta/push');
const meta = (await metaRef.get()).data() || {};
const msgs = [];
// Ukrainian versions: each person gets notifications in the language they picked in the app.
const ukPl = (n, f) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? f[0] : a >= 2 && a <= 4 && (b < 12 || b > 14) ? f[1] : f[2]; };
const ukYears = n => `${n} ${ukPl(n, ['рік', 'роки', 'років'])}`;
const ukMs = t => { let m; if ((m = /^(\d+) days together$/i.exec(t))) return `${m[1]} ${ukPl(+m[1], ['день', 'дні', 'днів'])} разом`; if (/^half a year together$/i.test(t)) return 'Пів року разом'; if ((m = /^(\d+) years? together$/i.exec(t))) return `${ukYears(+m[1])} разом`; return t; };
const ukWhen = d => d === 0 ? 'Сьогодні' : d === 1 ? 'Завтра' : 'Через тиждень';
if (TEST) msgs.push({ kind: 'test', title: 'Test notification 🐾', body: 'Notifications work! Meow from the cats.', uk: { title: 'Тестове сповіщення 🐾', body: 'Сповіщення працюють! Мяу від котиків.' }, link: SITE + '#dates' });

// 1. New love notes since the last run (the first run only remembers "now").
const since = typeof meta.lastNoteAt === 'number' ? meta.lastNoteAt : Date.now();
let lastNoteAt = since;
const notes = (await db.collection('notes').where('at', '>', since).get()).docs.map(d => d.data());
for (const n of notes) {
  lastNoteAt = Math.max(lastNoteAt, Number(n.at) || 0);
  msgs.push({ except: n.by, kind: 'note', title: `New love note from ${nameOf(n.by)}`, body: trunc(n.text), uk: { title: `Нова записка від ${nameOf(n.by)}`, body: trunc(n.text) }, link: SITE + '#notes' });
}

// 2. Daily reminders, once a day after 9:00.
let remindedOn = meta.remindedOn || '';
if (hour >= 9 && remindedOn !== todayStr) {
  remindedOn = todayStr;
  const when = d => d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : 'In a week';
  const dates = (await db.collection('dates').get()).docs.map(d => d.data());
  for (const it of dates) {
    if (it.kind === 'Together since') continue;
    const n = nextOf(it); if (!n || ![0, 1, 7].includes(n.days)) continue;
    let title = `${when(n.days)}: ${it.title}`;
    if (n.days === 0 && it.kind === 'Birthday') title = `Happy birthday! ${it.title}`;
    if (n.days === 0 && it.kind === 'Anniversary') title = `Happy anniversary! ${it.title}`;
    const body = it.kind === 'Birthday' && n.years ? `Turns ${n.years}` : it.kind === 'Anniversary' && n.years ? `${n.years} year${n.years === 1 ? '' : 's'}` : (it.note ? trunc(it.note) : 'Open Us two');
    let ukTitle = `${ukWhen(n.days)}: ${it.title}`;
    if (n.days === 0 && it.kind === 'Birthday') ukTitle = `З днем народження! ${it.title}`;
    if (n.days === 0 && it.kind === 'Anniversary') ukTitle = `З річницею! ${it.title}`;
    const ukBody = it.kind === 'Birthday' && n.years ? `Виповнюється ${n.years}` : it.kind === 'Anniversary' && n.years ? ukYears(n.years) : (it.note ? trunc(it.note) : 'Відкрий «Ми двоє»');
    msgs.push({ kind: 'date', title, body, uk: { title: ukTitle, body: ukBody }, link: SITE + '#dates' });
  }
  const tg = dates.find(i => i.kind === 'Together since' && parse(i.date));
  const ms = tg && nextMilestone(parse(tg.date));
  if (ms && [0, 1, 7].includes(ms.days)) {
    msgs.push({ kind: 'date', title: ms.days === 0 ? `Happy ${ms.title.toLowerCase()}!` : `${when(ms.days)}: ${ms.title}`, body: ms.days === 0 ? 'Open Us two to celebrate' : 'A little milestone is coming', uk: { title: ms.days === 0 ? `Вітаємо: ${ukMs(ms.title).toLowerCase()}!` : `${ukWhen(ms.days)}: ${ukMs(ms.title)}`, body: ms.days === 0 ? 'Відкрий «Ми двоє», щоб відсвяткувати' : 'Скоро маленька річниця' }, link: SITE + '#dates' });
  }
  const jar = (await db.collection('jar').get()).docs.map(d => d.data());
  for (const j of jar) {
    if (j.openedAt || j.kind !== 'On a date' || j.on !== todayStr || !j.by) continue;
    msgs.push({ except: j.by, kind: 'jar', title: `A note from ${nameOf(j.by)} opens today 🫙`, body: 'Open the love jar in Us two', uk: { title: `Сьогодні відкривається записка від ${nameOf(j.by)} 🫙`, body: 'Відкрий баночку любові в «Ми двоє»' }, link: SITE + '#notes' });
  }
  const plans = (await db.collection('plans').get()).docs.map(d => d.data());
  for (const p of plans) {
    const d = parse(p.date); if (p.done || !d) continue;
    const n = daysTo(d); if (n !== 0 && n !== 1) continue;
    msgs.push({ kind: 'plan', title: `${when(n)}: ${p.title}`, body: p.place ? trunc(p.place) : 'From your plans', uk: { title: `${ukWhen(n)}: ${p.title}`, body: p.place ? trunc(p.place) : 'З ваших планів' }, link: SITE + '#plans' });
  }
}

// Send.
const dead = new Set();
const langOf = uid => (people[uid] && people[uid].lang === 'uk') ? 'uk' : 'en';
for (const m0 of msgs) for (const lang of ['en', 'uk']) {
  const m = lang === 'uk' && m0.uk ? { ...m0, ...m0.uk } : m0;
  const to = tokens.filter(t => (!m.except || t.uid !== m.except) && langOf(t.uid) === lang).map(t => t.token).filter(t => !dead.has(t));
  if (!to.length) continue;
  const res = await fcm.sendEachForMulticast({
    tokens: to,
    notification: { title: m.title, body: m.body },
    data: { kind: m.kind, link: m.link },
    webpush: { fcmOptions: { link: m.link }, notification: { icon: SITE + 'icon-192.png', badge: SITE + 'icon-192.png', tag: m.kind + ':' + m.title } },
  });
  res.responses.forEach((r, i) => {
    const code = r.error && r.error.code;
    if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') dead.add(to[i]);
  });
  console.log(`${m.kind} [${lang}]: "${m.title}" → ${res.successCount}/${to.length}`);
}
for (const t of dead) await db.doc('tokens/' + t).delete();
await metaRef.set({ lastNoteAt, remindedOn, lastRun: Date.now() }, { merge: true });
console.log(`Done: ${msgs.length} message(s), ${dead.size} old device(s) removed.`);
