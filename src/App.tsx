import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ADHKAR_CATEGORIES,
  HOURLY_DHIKR_CHOICES,
  TASBIH_ADHKAR,
  type Dhikr,
} from './lib/adhkar-data';
import { loadJSON, saveJSON, todayKey, vibrate } from './lib/storage';

/* ============================== Types & settings ============================== */

type ThemeId = 'emerald' | 'night' | 'sand' | 'sky';
type ClockType = 'digital' | 'analog';
type TabId = 'home' | 'adhkar' | 'tasbih' | 'prayer' | 'settings';

interface Settings {
  theme: ThemeId;
  showSeconds: boolean;
  clockType: ClockType;
}

const DEFAULT_SETTINGS: Settings = {
  theme: 'emerald',
  showSeconds: true,
  clockType: 'digital',
};

const THEMES: { id: ThemeId; label: string; swatch: string }[] = [
  { id: 'emerald', label: 'زمردي', swatch: 'linear-gradient(145deg,#0f5c44,#063a2b)' },
  { id: 'night', label: 'ليلي', swatch: 'linear-gradient(145deg,#1b2740,#070b14)' },
  { id: 'sand', label: 'رملي', swatch: 'linear-gradient(145deg,#f3e9d2,#d9c08a)' },
  { id: 'sky', label: 'سماوي', swatch: 'linear-gradient(145deg,#2a7ab5,#0d3a5c)' },
];

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'home', label: 'الرئيسية', icon: '🕐' },
  { id: 'adhkar', label: 'الأذكار', icon: '📿' },
  { id: 'tasbih', label: 'المسبحة', icon: '🔢' },
  { id: 'prayer', label: 'مواقيت الصلاة', icon: '🕌' },
  { id: 'settings', label: 'الإعدادات', icon: '⚙️' },
];

/* ============================== Small shared UI ============================== */

function ProgressRing({
  value,
  children,
}: {
  value: number;
  children: React.ReactNode;
}) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const v = Math.min(1, Math.max(0, value));
  return (
    <div className="counter-ring">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="var(--surface-strong)"
          strokeWidth="5"
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          style={{ transition: 'stroke-dashoffset 0.25s ease' }}
        />
      </svg>
      <div className="counter-center">{children}</div>
    </div>
  );
}

function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`switch${on ? ' on' : ''}`}
      onClick={() => onChange(!on)}
    />
  );
}

function ThemePicker({
  theme,
  onChange,
}: {
  theme: ThemeId;
  onChange: (t: ThemeId) => void;
}) {
  return (
    <div className="theme-swatches" role="radiogroup" aria-label="لون وخلفية الساعة">
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={theme === t.id}
          aria-label={t.label}
          title={t.label}
          className={`swatch${theme === t.id ? ' selected' : ''}`}
          style={{ background: t.swatch }}
          onClick={() => onChange(t.id)}
        />
      ))}
    </div>
  );
}

/* ============================== Home / clock ============================== */

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

function hijriDate(d: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).formatToParts(d);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('day')} ${get('month')} ${get('year')} هـ`;
  } catch {
    return '';
  }
}

function useNow(intervalMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function AnalogClock({ now, showSeconds }: { now: Date; showSeconds: boolean }) {
  const ms = now.getMilliseconds();
  const s = now.getSeconds() + ms / 1000;
  const m = now.getMinutes() + s / 60;
  const h = (now.getHours() % 12) + m / 60;
  const hand = (deg: number, len: number, width: number, color: string) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return (
      <line
        x1="150"
        y1="150"
        x2={150 + Math.cos(a) * len}
        y2={150 + Math.sin(a) * len}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
      />
    );
  };
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const a = ((i * 6 - 90) * Math.PI) / 180;
    const major = i % 5 === 0;
    const r1 = major ? 124 : 132;
    return (
      <line
        key={i}
        x1={150 + Math.cos(a) * r1}
        y1={150 + Math.sin(a) * r1}
        x2={150 + Math.cos(a) * 140}
        y2={150 + Math.sin(a) * 140}
        stroke="var(--accent)"
        strokeWidth={major ? 4 : 1.6}
        strokeLinecap="round"
        opacity={major ? 1 : 0.55}
      />
    );
  });
  return (
    <svg className="analog-clock" viewBox="0 0 300 300" role="img" aria-label="ساعة عقارب">
      <circle cx="150" cy="150" r="146" fill="var(--surface)" stroke="var(--border)" strokeWidth="2" />
      {ticks}
      {hand(h * 30, 78, 11, 'var(--text)')}
      {hand(m * 6, 112, 8, 'var(--text)')}
      {showSeconds && hand(s * 6, 124, 3.5, 'var(--accent)')}
      <circle cx="150" cy="150" r="9" fill="var(--accent)" />
    </svg>
  );
}

function Home({
  settings,
  updateSettings,
}: {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
}) {
  const smooth = settings.clockType === 'analog' || settings.showSeconds;
  const now = useNow(smooth ? 100 : 1000);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');

  return (
    <div>
      <h1 className="app-title">ذِكري – ساعتي وذكري</h1>
      <p className="app-subtitle">ساعتك وذكرك في مكان واحد</p>

      <div className="card clock-wrap">
        {settings.clockType === 'digital' ? (
          <div className="digital-clock" aria-label={`الساعة ${hh}:${mm}`}>
            {hh}:{mm}
            {settings.showSeconds && <span className="seconds">:{ss}</span>}
          </div>
        ) : (
          <AnalogClock now={now} showSeconds={settings.showSeconds} />
        )}
        <div className="weekday">{WEEKDAYS[now.getDay()]}</div>
        <div className="date-line">
          {now.getDate()} {MONTHS[now.getMonth()]} {now.getFullYear()} م
        </div>
        <div className="date-line hijri">{hijriDate(now)}</div>
      </div>

      <div className="row center" style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={`chip${settings.clockType === 'digital' ? ' selected' : ''}`}
          onClick={() => updateSettings({ clockType: 'digital' })}
        >
          ساعة رقمية
        </button>
        <button
          type="button"
          className={`chip${settings.clockType === 'analog' ? ' selected' : ''}`}
          onClick={() => updateSettings({ clockType: 'analog' })}
        >
          ساعة عقارب
        </button>
        <button
          type="button"
          className={`chip${settings.showSeconds ? ' selected' : ''}`}
          onClick={() => updateSettings({ showSeconds: !settings.showSeconds })}
        >
          الثواني {settings.showSeconds ? 'ظاهرة' : 'مخفية'}
        </button>
      </div>

      <div className="card">
        <div style={{ textAlign: 'center', fontWeight: 800, marginBottom: 4 }}>
          لون وخلفية الساعة
        </div>
        <ThemePicker theme={settings.theme} onChange={(theme) => updateSettings({ theme })} />
      </div>
    </div>
  );
}

/* ============================== Tasbih ============================== */

interface TasbihState {
  counts: Record<string, number>;
  selected: string;
  goal: number;
  dailyTotal: number;
  day: string;
}

const DEFAULT_TASBIH: TasbihState = {
  counts: {},
  selected: TASBIH_ADHKAR[0],
  goal: 33,
  dailyTotal: 0,
  day: todayKey(),
};

function Tasbih() {
  const [state, setState] = useState<TasbihState>(() => {
    const loaded = loadJSON('dhikri:tasbih', DEFAULT_TASBIH);
    // daily total resets on a new day
    return loaded.day === todayKey()
      ? loaded
      : { ...loaded, dailyTotal: 0, day: todayKey() };
  });

  useEffect(() => saveJSON('dhikri:tasbih', state), [state]);

  const count = state.counts[state.selected] ?? 0;
  const goalReached = count >= state.goal;

  const tap = () => {
    vibrate(10);
    setState((prev) => {
      const day = todayKey();
      const dailyTotal = prev.day === day ? prev.dailyTotal + 1 : 1;
      return {
        ...prev,
        day,
        dailyTotal,
        counts: { ...prev.counts, [prev.selected]: (prev.counts[prev.selected] ?? 0) + 1 },
      };
    });
  };

  const reset = () => {
    if (!window.confirm(`تصفير عدّاد «${state.selected}»؟`)) return;
    setState((prev) => ({
      ...prev,
      counts: { ...prev.counts, [prev.selected]: 0 },
    }));
  };

  return (
    <div>
      <div className="row center" style={{ marginBottom: 6 }}>
        {TASBIH_ADHKAR.map((d) => (
          <button
            key={d}
            type="button"
            className={`chip${state.selected === d ? ' selected' : ''}`}
            onClick={() => setState((prev) => ({ ...prev, selected: d }))}
          >
            {d}
          </button>
        ))}
      </div>

      <ProgressRing value={state.goal > 0 ? count / state.goal : 0}>
        <div className="counter-number">{count}</div>
        <div className="counter-dhikr">{state.selected}</div>
        <div className="note">الهدف {state.goal}</div>
      </ProgressRing>

      {goalReached && <div className="goal-done">أحسنت، أكملت الهدف 🌿</div>}

      <button type="button" className="tap-button" onClick={tap}>
        سبّح
      </button>

      <div className="row center" style={{ marginBottom: 14 }}>
        {[33, 100, 1000].map((g) => (
          <button
            key={g}
            type="button"
            className={`chip${state.goal === g ? ' selected' : ''}`}
            onClick={() => setState((prev) => ({ ...prev, goal: g }))}
          >
            هدف {g}
          </button>
        ))}
        <button type="button" className="chip" onClick={reset}>
          إعادة التصفير
        </button>
      </div>

      <div className="card" style={{ textAlign: 'center' }}>
        <div className="note">إجمالي التسبيحات اليوم</div>
        <div style={{ fontSize: '1.8rem', fontWeight: 800 }}>{state.dailyTotal}</div>
      </div>
    </div>
  );
}

/* ============================== Timer ============================== */

interface TimerState {
  endAt: number | null; // epoch ms while running
  totalMs: number;
  remainingMs: number | null; // set while paused
  finished: boolean;
}

const DEFAULT_TIMER: TimerState = {
  endAt: null,
  totalMs: 0,
  remainingMs: null,
  finished: false,
};

function beep() {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.45, 0.9].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + offset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.4);
    });
  } catch {
    // audio not available — visual alert still shows
  }
}

function formatHMS(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function Timer() {
  const [timer, setTimer] = useState<TimerState>(() =>
    loadJSON('dhikri:timer', DEFAULT_TIMER),
  );
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(5);
  const [seconds, setSeconds] = useState(0);
  const [, setTick] = useState(0);
  const alertedRef = useRef(false);

  useEffect(() => saveJSON('dhikri:timer', timer), [timer]);

  const running = timer.endAt !== null;
  const paused = !running && timer.remainingMs !== null && !timer.finished;

  // tick while running; finish exactly by end-timestamp math
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setTick((t) => t + 1);
      if (timer.endAt !== null && Date.now() >= timer.endAt) {
        setTimer((prev) => ({ ...prev, endAt: null, remainingMs: 0, finished: true }));
      }
    }, 200);
    return () => clearInterval(id);
  }, [running, timer.endAt]);

  // alert once when finished (including if it finished while app was closed)
  useEffect(() => {
    if (timer.finished && !alertedRef.current) {
      alertedRef.current = true;
      beep();
      vibrate([200, 100, 200, 100, 400]);
    }
    if (!timer.finished) alertedRef.current = false;
  }, [timer.finished]);

  const remainingMs = running
    ? Math.max(0, (timer.endAt ?? Date.now()) - Date.now())
    : (timer.remainingMs ?? 0);
  const progress = timer.totalMs > 0 ? 1 - remainingMs / timer.totalMs : 0;

  const start = useCallback(
    (totalMs: number) => {
      if (totalMs <= 0) return;
      setTimer({ endAt: Date.now() + totalMs, totalMs, remainingMs: null, finished: false });
    },
    [],
  );

  const startFromInputs = () =>
    start(((hours * 60 + minutes) * 60 + seconds) * 1000);

  const pause = () =>
    setTimer((prev) => ({
      ...prev,
      endAt: null,
      remainingMs: prev.endAt ? Math.max(0, prev.endAt - Date.now()) : prev.remainingMs,
    }));

  const resume = () =>
    setTimer((prev) => ({
      ...prev,
      endAt: Date.now() + (prev.remainingMs ?? 0),
      remainingMs: null,
    }));

  const reset = () => setTimer(DEFAULT_TIMER);

  return (
    <div>
      {timer.finished ? (
        <div className="timer-finished">⏰ انتهى الوقت</div>
      ) : (
        <ProgressRing value={running || paused ? progress : 0}>
          <div className="timer-display" style={{ fontSize: '2.6rem' }}>
            {formatHMS(remainingMs)}
          </div>
          <div className="note">{running ? 'المؤقت يعمل' : paused ? 'متوقف مؤقتًا' : 'المؤقت'}</div>
        </ProgressRing>
      )}

      {!running && !paused && (
        <>
          <div className="timer-inputs">
            <label>
              ساعات
              <input
                type="number"
                min={0}
                max={99}
                value={hours}
                onChange={(e) => setHours(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
            <label>
              دقائق
              <input
                type="number"
                min={0}
                max={59}
                value={minutes}
                onChange={(e) => setMinutes(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
            <label>
              ثوانٍ
              <input
                type="number"
                min={0}
                max={59}
                value={seconds}
                onChange={(e) => setSeconds(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
          </div>
          <div className="row center" style={{ marginBottom: 14 }}>
            {[5, 10, 15, 30].map((min) => (
              <button
                key={min}
                type="button"
                className="chip"
                onClick={() => {
                  setHours(0);
                  setMinutes(min);
                  setSeconds(0);
                }}
              >
                {min} دقيقة
              </button>
            ))}
          </div>
        </>
      )}

      <div className="row center">
        {!running && !paused && (
          <button type="button" className="btn primary" onClick={startFromInputs}>
            بدء
          </button>
        )}
        {running && (
          <button type="button" className="btn primary" onClick={pause}>
            إيقاف مؤقت
          </button>
        )}
        {paused && (
          <button type="button" className="btn primary" onClick={resume}>
            استكمال
          </button>
        )}
        {(running || paused || timer.finished) && (
          <button type="button" className="btn" onClick={reset}>
            إعادة ضبط
          </button>
        )}
      </div>

      <p className="note" style={{ textAlign: 'center', marginTop: 14 }}>
        التنبيه يعمل والتطبيق مفتوح — نظام iPhone يوقف التطبيقات في الخلفية.
      </p>
    </div>
  );
}

function TasbihTab() {
  const [segment, setSegment] = useState<'tasbih' | 'timer'>('tasbih');
  return (
    <div>
      <h2 className="section-title">المسبحة والمؤقت</h2>
      <div className="segment" role="tablist" aria-label="المسبحة أو المؤقت">
        <button
          type="button"
          role="tab"
          aria-selected={segment === 'tasbih'}
          className={segment === 'tasbih' ? 'selected' : ''}
          onClick={() => setSegment('tasbih')}
        >
          المسبحة
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={segment === 'timer'}
          className={segment === 'timer' ? 'selected' : ''}
          onClick={() => setSegment('timer')}
        >
          المؤقت
        </button>
      </div>
      {segment === 'tasbih' ? <Tasbih /> : <Timer />}
    </div>
  );
}

/* ============================== Adhkar ============================== */

interface Reminders {
  hourly: boolean;
  hourlyDhikr: string;
  salawatHalfHour: boolean;
  morning: boolean;
  morningTime: string;
  evening: boolean;
  eveningTime: string;
}

const DEFAULT_REMINDERS: Reminders = {
  hourly: false,
  hourlyDhikr: HOURLY_DHIKR_CHOICES[0],
  salawatHalfHour: false,
  morning: false,
  morningTime: '06:00',
  evening: false,
  eveningTime: '17:00',
};

interface AdhkarProgress {
  favorites: string[];
  done: Record<string, number>; // dhikr id -> taps completed today
  day: string;
}

const DEFAULT_PROGRESS: AdhkarProgress = { favorites: [], done: {}, day: todayKey() };

const CATEGORY_ICONS: Record<string, string> = {
  morning: '🌅',
  evening: '🌙',
  sleep: '🛏️',
  'after-prayer': '🤲',
  favorites: '⭐',
};

function DhikrCard({
  dhikr,
  doneCount,
  isFavorite,
  onTap,
  onToggleFavorite,
}: {
  dhikr: Dhikr;
  doneCount: number;
  isFavorite: boolean;
  onTap: () => void;
  onToggleFavorite: () => void;
}) {
  const remaining = Math.max(0, dhikr.count - doneCount);
  const finished = remaining === 0;
  return (
    <div className={`dhikr-card${finished ? ' done' : ''}`}>
      <div className="dhikr-head">
        <span className="dhikr-title">{dhikr.title ?? ''}</span>
        <button
          type="button"
          className={`star-btn${isFavorite ? ' fav' : ''}`}
          aria-label={isFavorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
          onClick={onToggleFavorite}
        >
          {isFavorite ? '★' : '☆'}
        </button>
      </div>
      <p className="dhikr-text">{dhikr.text}</p>
      <button type="button" className="count-btn" onClick={onTap} disabled={finished}>
        <span
          className="fill"
          style={{ width: `${dhikr.count > 0 ? (doneCount / dhikr.count) * 100 : 0}%` }}
        />
        <span>{finished ? 'أتممت هذا الذكر ✓' : 'اضغط للعدّ'}</span>
        <span>
          {remaining} / {dhikr.count}
        </span>
      </button>
    </div>
  );
}

function AdhkarTab() {
  const [reminders, setReminders] = useState<Reminders>(() =>
    loadJSON('dhikri:reminders', DEFAULT_REMINDERS),
  );
  const [progress, setProgress] = useState<AdhkarProgress>(() => {
    const loaded = loadJSON('dhikri:adhkar-progress', DEFAULT_PROGRESS);
    return loaded.day === todayKey()
      ? loaded
      : { ...loaded, done: {}, day: todayKey() };
  });
  const [openCategory, setOpenCategory] = useState<string | null>(null);

  useEffect(() => saveJSON('dhikri:reminders', reminders), [reminders]);
  useEffect(() => saveJSON('dhikri:adhkar-progress', progress), [progress]);

  const patchReminders = (patch: Partial<Reminders>) =>
    setReminders((prev) => ({ ...prev, ...patch }));

  const tapDhikr = (dhikr: Dhikr) => {
    vibrate(10);
    setProgress((prev) => {
      const day = todayKey();
      const done = prev.day === day ? prev.done : {};
      const current = done[dhikr.id] ?? 0;
      if (current >= dhikr.count) return prev;
      return { ...prev, day, done: { ...done, [dhikr.id]: current + 1 } };
    });
  };

  const toggleFavorite = (id: string) =>
    setProgress((prev) => ({
      ...prev,
      favorites: prev.favorites.includes(id)
        ? prev.favorites.filter((f) => f !== id)
        : [...prev.favorites, id],
    }));

  const favoriteItems = useMemo(() => {
    const all = ADHKAR_CATEGORIES.flatMap((c) => c.items);
    return progress.favorites
      .map((id) => all.find((d) => d.id === id))
      .filter((d): d is Dhikr => Boolean(d));
  }, [progress.favorites]);

  const activeCategory = ADHKAR_CATEGORIES.find((c) => c.id === openCategory);
  const showingFavorites = openCategory === 'favorites';
  const items = showingFavorites ? favoriteItems : (activeCategory?.items ?? []);
  const activeTitle = showingFavorites ? 'المفضلة' : activeCategory?.title;

  return (
    <div>
      <h2 className="section-title">الأذكار</h2>

      {openCategory === null && (
        <>
          <div className="card">
            <div style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: 4 }}>
              إعدادات التذكير
            </div>
            <div className="switch-row">
              <span className="label">ذكر كل ساعة</span>
              <Switch
                label="ذكر كل ساعة"
                on={reminders.hourly}
                onChange={(v) => patchReminders({ hourly: v })}
              />
            </div>
            {reminders.hourly && (
              <div className="switch-row">
                <span className="label">الذكر</span>
                <select
                  aria-label="اختيار الذكر كل ساعة"
                  value={reminders.hourlyDhikr}
                  onChange={(e) => patchReminders({ hourlyDhikr: e.target.value })}
                >
                  {HOURLY_DHIKR_CHOICES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="switch-row">
              <span className="label">الصلاة على النبي ﷺ كل نصف ساعة</span>
              <Switch
                label="الصلاة على النبي كل نصف ساعة"
                on={reminders.salawatHalfHour}
                onChange={(v) => patchReminders({ salawatHalfHour: v })}
              />
            </div>
            <div className="switch-row">
              <span className="label">تذكير أذكار الصباح</span>
              <span className="row">
                <input
                  type="time"
                  aria-label="وقت تذكير أذكار الصباح"
                  value={reminders.morningTime}
                  onChange={(e) => patchReminders({ morningTime: e.target.value })}
                />
                <Switch
                  label="تذكير أذكار الصباح"
                  on={reminders.morning}
                  onChange={(v) => patchReminders({ morning: v })}
                />
              </span>
            </div>
            <div className="switch-row">
              <span className="label">تذكير أذكار المساء</span>
              <span className="row">
                <input
                  type="time"
                  aria-label="وقت تذكير أذكار المساء"
                  value={reminders.eveningTime}
                  onChange={(e) => patchReminders({ eveningTime: e.target.value })}
                />
                <Switch
                  label="تذكير أذكار المساء"
                  on={reminders.evening}
                  onChange={(v) => patchReminders({ evening: v })}
                />
              </span>
            </div>
            <p className="note" style={{ marginBottom: 0 }}>
              الإشعارات والصوت سيُفعَّلان في المرحلة الثالثة — إعداداتك محفوظة من الآن.
            </p>
          </div>

          <div className="category-grid">
            {ADHKAR_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                className="category-card"
                onClick={() => setOpenCategory(c.id)}
              >
                <span className="cat-icon">{CATEGORY_ICONS[c.id]}</span>
                {c.title}
              </button>
            ))}
            <button
              type="button"
              className="category-card"
              onClick={() => setOpenCategory('favorites')}
            >
              <span className="cat-icon">{CATEGORY_ICONS.favorites}</span>
              المفضلة
            </button>
          </div>
        </>
      )}

      {openCategory !== null && (
        <>
          <button
            type="button"
            className="btn back-btn"
            onClick={() => setOpenCategory(null)}
          >
            → رجوع للأقسام
          </button>
          <h3 className="section-title">
            {CATEGORY_ICONS[openCategory]} {activeTitle}
          </h3>
          {items.length === 0 && (
            <div className="card placeholder">
              <p className="note">
                لا توجد أذكار مفضلة بعد — اضغط نجمة ☆ بجانب أي ذكر لإضافته هنا.
              </p>
            </div>
          )}
          {items.map((dhikr) => (
            <DhikrCard
              key={dhikr.id}
              dhikr={dhikr}
              doneCount={progress.done[dhikr.id] ?? 0}
              isFavorite={progress.favorites.includes(dhikr.id)}
              onTap={() => tapDhikr(dhikr)}
              onToggleFavorite={() => toggleFavorite(dhikr.id)}
            />
          ))}
        </>
      )}
    </div>
  );
}

/* ============================== Prayer placeholder ============================== */

function PrayerTab() {
  return (
    <div>
      <h2 className="section-title">مواقيت الصلاة</h2>
      <div className="card placeholder">
        <div className="big-icon">🕌</div>
        <p style={{ fontWeight: 800, fontSize: '1.15rem' }}>
          مواقيت الصلاة — تُبنى في المرحلة الرابعة
        </p>
        <p className="note">
          ستُحسب المواقيت على جهازك حسب موقعك وطريقة الحساب التي تختارها، دون إرسال موقعك
          لأي جهة خارجية.
        </p>
      </div>
    </div>
  );
}

/* ============================== Settings ============================== */

function SettingsTab({
  settings,
  updateSettings,
}: {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
}) {
  return (
    <div>
      <h2 className="section-title">الإعدادات</h2>

      <div className="card">
        <div style={{ fontWeight: 800, marginBottom: 4 }}>لون وخلفية الساعة</div>
        <ThemePicker theme={settings.theme} onChange={(theme) => updateSettings({ theme })} />
        <div className="switch-row">
          <span className="label">إظهار الثواني</span>
          <Switch
            label="إظهار الثواني"
            on={settings.showSeconds}
            onChange={(v) => updateSettings({ showSeconds: v })}
          />
        </div>
        <div className="switch-row">
          <span className="label">نوع الساعة الافتراضي</span>
          <span className="row">
            <button
              type="button"
              className={`chip${settings.clockType === 'digital' ? ' selected' : ''}`}
              onClick={() => updateSettings({ clockType: 'digital' })}
            >
              رقمية
            </button>
            <button
              type="button"
              className={`chip${settings.clockType === 'analog' ? ' selected' : ''}`}
              onClick={() => updateSettings({ clockType: 'analog' })}
            >
              عقارب
            </button>
          </span>
        </div>
      </div>

      <div className="card">
        <div style={{ fontWeight: 800, marginBottom: 8 }}>حول التطبيق</div>
        <p className="note" style={{ marginTop: 0 }}>
          «ذِكري – ساعتي وذكري» تطبيق عربي يجمع الساعة بالتاريخين الميلادي والهجري،
          والمسبحة الإلكترونية، والمؤقت، وأذكار الصباح والمساء وقبل النوم وبعد الصلاة.
          كل بياناتك وإعداداتك محفوظة على جهازك فقط — لا تسجيل دخول، لا إعلانات،
          ولا تُرسل أي بيانات لأي جهة خارجية.
        </p>
        <p className="note">
          حدود iPhone بصراحة: نسخة الويب (PWA) لا تستطيع إنشاء ويدجت أصلي للشاشة
          الرئيسية (WidgetKit) — ذلك يحتاج نسخة Native مستقبلًا. وتشغيل الصوت تلقائيًا
          في الخلفية خاضع لقيود نظام iOS، لذلك ستُستخدم الإشعارات حيثما أمكن في
          المرحلة الثالثة.
        </p>
      </div>
    </div>
  );
}

/* ============================== App shell ============================== */

export default function App() {
  const [tab, setTab] = useState<TabId>('home');
  const [settings, setSettings] = useState<Settings>(() =>
    loadJSON('dhikri:settings', DEFAULT_SETTINGS),
  );

  useEffect(() => saveJSON('dhikri:settings', settings), [settings]);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => setSettings((prev) => ({ ...prev, ...patch })),
    [],
  );

  return (
    <div className="app" data-theme={settings.theme}>
      <main className="screen">
        {tab === 'home' && <Home settings={settings} updateSettings={updateSettings} />}
        {tab === 'adhkar' && <AdhkarTab />}
        {tab === 'tasbih' && <TasbihTab />}
        {tab === 'prayer' && <PrayerTab />}
        {tab === 'settings' && (
          <SettingsTab settings={settings} updateSettings={updateSettings} />
        )}
      </main>

      <nav className="bottom-nav" aria-label="التنقل الرئيسي">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? 'active' : ''}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => setTab(t.id)}
          >
            <span className="nav-icon" aria-hidden="true">
              {t.icon}
            </span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
