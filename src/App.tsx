import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ADHKAR_CATEGORIES,
  HOURLY_DHIKR_CHOICES,
  TASBIH_ADHKAR,
  type Dhikr,
} from './lib/adhkar-data';
import { loadJSON, saveJSON, todayKey, vibrate } from './lib/storage';
import { Coordinates, CalculationMethod, Madhab, PrayerTimes } from 'adhan';
import {
  getArabicVoices,
  onVoicesChanged,
  speak,
  speechSupported,
  stopSpeaking,
} from './lib/speech';
import { verseAudioUrl, verseOfDay } from './lib/verses';

/* ============================== Types & settings ============================== */

type ThemeId = 'emerald' | 'night' | 'sand' | 'sky' | 'auto';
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
  {
    id: 'auto',
    label: 'تلقائي حسب الجهاز',
    swatch: 'linear-gradient(90deg,#0f5c44 50%,#101623 50%)',
  },
];

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'home', label: 'الرئيسية', icon: '🕐' },
  { id: 'adhkar', label: 'الأذكار', icon: '📿' },
  { id: 'tasbih', label: 'المسبحة', icon: '🔢' },
  { id: 'prayer', label: 'مواقيت الصلاة', icon: '🕌' },
  { id: 'settings', label: 'الإعدادات', icon: '⚙️' },
];

/* ============================== Sound settings ============================== */

type ReciterId = 'afasy' | 'fares' | 'jebril';

interface SoundSettings {
  voiceReminders: boolean;
  voiceURI: string;
  rate: number; // 0.5–1.5
  volume: number; // 0–1
  reciter: ReciterId;
}

const DEFAULT_SOUND: SoundSettings = {
  voiceReminders: true,
  voiceURI: '',
  rate: 0.9,
  volume: 1,
  reciter: 'jebril',
};

const RECITERS: { id: ReciterId; label: string }[] = [
  { id: 'afasy', label: 'مشاري راشد العفاسي' },
  { id: 'fares', label: 'فارس عباد' },
  { id: 'jebril', label: 'محمد جبريل' },
];

// Human recordings of the full morning/evening adhkar (verified MP3s).
const RECORDINGS: Record<'morning' | 'evening', Record<ReciterId, string>> = {
  morning: {
    afasy:
      'https://elmqal.com/wp-content/uploads/2019/10/%d8%a7%d8%b0%d9%83%d8%a7%d8%b1-%d8%a7%d9%84%d8%b5%d8%a8%d8%a7%d8%ad-%d9%85%d8%b4%d8%a7%d8%b1%d9%8a-%d8%a7%d9%84%d8%b9%d9%81%d8%a7%d8%b3%d9%8a.mp3',
    fares:
      'https://elmqal.com/wp-content/uploads/2019/10/%d8%a7%d8%b0%d9%83%d8%a7%d8%b1-%d8%a7%d9%84%d8%b5%d8%a8%d8%a7%d8%ad-%d9%81%d8%a7%d8%b1%d8%b3-%d8%b9%d8%a8%d8%a7%d8%af.mp3',
    jebril:
      'https://elmqal.com/wp-content/uploads/2019/10/%d8%a3%d8%b0%d9%83%d8%a7%d8%b1-%d8%a7%d9%84%d8%b5%d8%a8%d8%a7%d8%ad-%d9%85%d8%ad%d9%85%d8%af-%d8%ac%d8%a8%d8%b1%d9%8a%d9%84.mp3',
  },
  evening: {
    afasy:
      'https://elmqal.com/wp-content/uploads/2019/10/%d8%a7%d8%b0%d9%83%d8%a7%d8%b1-%d8%a7%d9%85%d8%b3%d8%a7%d8%a1-%d9%85%d8%b4%d8%a7%d8%b1%d9%8a-%d8%a7%d9%84%d8%b9%d9%81%d8%a7%d8%b3%d9%8a.mp3',
    fares:
      'https://elmqal.com/wp-content/uploads/2019/10/%d8%a7%d8%b0%d9%83%d8%a7%d8%b1-%d8%a7%d9%84%d9%85%d8%b3%d8%a7%d8%a1-%d9%81%d8%a7%d8%b1%d8%b3-%d8%b9%d8%a8%d8%a7%d8%af.mp3',
    jebril:
      'https://elmqal.com/wp-content/uploads/2019/10/%d8%a3%d8%b0%d9%83%d8%a7%d8%b1-%d8%a7%d9%85%d8%b3%d8%a7%d8%a1-%d9%85%d8%ad%d9%85%d8%af-%d8%ac%d8%a8%d8%b1%d9%8a%d9%84.mp3',
  },
};

const IOS_LIMITS_NOTE =
  'تنبيه: على iPhone تعمل الإشعارات والتذكير الصوتي أثناء فتح التطبيق. تشغيل الصوت تلقائيًا والتطبيق مغلق أو في الخلفية يخضع لقيود نظام iOS ولا يمكن ضمانه من تطبيق ويب.';

/**
 * Show a system notification, preferring the service worker registration
 * (required on iOS PWAs), then the Notification constructor.
 * Returns true if a notification was shown.
 */
async function showSystemNotification(body: string): Promise<boolean> {
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    return false;
  }
  const options: NotificationOptions = {
    body,
    icon: 'https://dhikri-dual-date-clock.lovable.app/icons/icon-192.png',
    dir: 'rtl',
    lang: 'ar',
  };
  try {
    if ('serviceWorker' in navigator) {
      // serviceWorker.ready never resolves when no SW is registered
      // (e.g. dev), so race it against a short timeout.
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 800)),
      ]);
      if (registration) {
        await registration.showNotification('ذِكري', options);
        return true;
      }
    }
  } catch {
    // fall through to the constructor / toast
  }
  try {
    new Notification('ذِكري', options);
    return true;
  } catch {
    return false;
  }
}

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
  const selected = THEMES.find((t) => t.id === theme);
  return (
    <>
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
      {selected && <div className="theme-caption">{selected.label}</div>}
    </>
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

/* ============================== Charging mode (§9) ============================== */

type WakeLockSentinelLike = { release: () => Promise<void> };

function ChargingMode({ onExit }: { onExit: () => void }) {
  const now = useNow(250);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');

  // Keep the screen awake while charging mode is open (best-effort:
  // Wake Lock is not available in every iOS version/context).
  useEffect(() => {
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const wakeLock = (
      navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      }
    ).wakeLock;

    const acquire = async () => {
      if (!wakeLock || document.visibilityState !== 'visible') return;
      try {
        const s = await wakeLock.request('screen');
        if (cancelled) {
          s.release().catch(() => undefined);
        } else {
          sentinel = s;
        }
      } catch {
        // denied / unsupported — charging clock still works
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      sentinel?.release().catch(() => undefined);
    };
  }, []);

  return (
    <div
      className="charging-overlay"
      role="button"
      aria-label="وضع الشحن — اضغط للخروج"
      onClick={onExit}
    >
      <button type="button" className="charging-exit" aria-label="إغلاق وضع الشحن">
        ✕
      </button>
      <div className="charging-clock">
        {hh}:{mm}
        <span className="charging-seconds">:{ss}</span>
      </div>
      <div className="charging-weekday">{WEEKDAYS[now.getDay()]}</div>
      <div className="charging-date">
        {now.getDate()} {MONTHS[now.getMonth()]} {now.getFullYear()} م
      </div>
      <div className="charging-date hijri">{hijriDate(now)}</div>
      <div className="charging-hint">اضغط في أي مكان للخروج</div>
    </div>
  );
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function InstallHint() {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dhikri:install-hint-dismissed') === '1';
    } catch {
      return false;
    }
  });
  if (dismissed || isStandalone()) return null;
  const dismiss = () => {
    try {
      localStorage.setItem('dhikri:install-hint-dismissed', '1');
    } catch {
      // storage unavailable — hint just hides for this session
    }
    setDismissed(true);
  };
  return (
    <div className="card install-hint">
      <span>
        📲 لتثبيت التطبيق: اضغط زر المشاركة ⬆️ ثم «إضافة إلى الشاشة الرئيسية»
      </span>
      <button type="button" aria-label="إخفاء تنبيه التثبيت" onClick={dismiss}>
        ✕
      </button>
    </div>
  );
}

function Home({
  settings,
  updateSettings,
  sound,
}: {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  sound: SoundSettings;
}) {
  const smooth = settings.clockType === 'analog' || settings.showSeconds;
  const now = useNow(smooth ? 100 : 1000);
  const [charging, setCharging] = useState(false);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');

  return (
    <div>
      {charging && <ChargingMode onExit={() => setCharging(false)} />}
      <h1 className="app-title">ذِكري – ساعتي وذكري</h1>
      <p className="app-subtitle">ساعتك وذكرك في مكان واحد</p>

      <InstallHint />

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
        <button type="button" className="chip" onClick={() => setCharging(true)}>
          🔌 وضع الشحن
        </button>
      </div>

      <div className="card">
        <div style={{ textAlign: 'center', fontWeight: 800, marginBottom: 4 }}>
          لون وخلفية الساعة
        </div>
        <ThemePicker theme={settings.theme} onChange={(theme) => updateSettings({ theme })} />
      </div>

      <VerseOfDay sound={sound} />
    </div>
  );
}

/* ============================== Verse of the day ============================== */

function VerseOfDay({ sound }: { sound: SoundSettings }) {
  const verse = verseOfDay();
  const [playing, setPlaying] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const queueRef = useRef<string[]>([]);

  const shareText = `${verse.text}\nسورة ${verse.surahName} — الآية ${verse.ayahLabel}`;

  const stopAudio = useCallback(() => {
    queueRef.current = [];
    audioRef.current?.pause();
    setPlaying(false);
  }, []);

  useEffect(
    () => () => {
      stopAudio();
      stopSpeaking();
    },
    [stopAudio],
  );

  const playNext = useCallback(() => {
    const audio = audioRef.current;
    const next = queueRef.current.shift();
    if (!audio || !next) {
      setPlaying(false);
      return;
    }
    audio.src = verseAudioUrl(next);
    audio.play().catch(() => {
      setPlaying(false);
      setAudioError(true);
    });
  }, []);

  const toggleListen = () => {
    if (playing) {
      stopAudio();
      return;
    }
    stopSpeaking();
    setSpeaking(false);
    setAudioError(false);
    queueRef.current = [...verse.audio];
    setPlaying(true);
    playNext();
  };

  const toggleSpeak = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    stopAudio();
    const ok = speak(verse.text, {
      voiceURI: sound.voiceURI,
      rate: sound.rate,
      volume: sound.volume,
      onEnd: () => setSpeaking(false),
    });
    setSpeaking(ok);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
    } catch {
      // fallback for older browsers / non-secure contexts
      const ta = document.createElement('textarea');
      ta.value = shareText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'آية اليوم', text: shareText });
        return;
      } catch {
        // user cancelled or share failed — fall through to copy
      }
    }
    await copy();
  };

  return (
    <div className="card verse-card">
      <div className="verse-head">
        <span style={{ fontWeight: 800 }}>📖 آية اليوم</span>
        <span className="note">
          سورة {verse.surahName} — الآية {verse.ayahLabel}
        </span>
      </div>
      <p className="verse-text">{verse.text}</p>
      <p className="verse-meaning">المعنى باختصار: {verse.meaning}</p>
      <div className="row center">
        <button type="button" className="chip" onClick={toggleListen}>
          {playing ? '⏹ إيقاف التلاوة' : '🎧 استماع'}
        </button>
        <button type="button" className="chip" onClick={toggleSpeak}>
          {speaking ? '⏹ إيقاف' : '🔊 قراءة آلية'}
        </button>
        <button type="button" className="chip" onClick={copy}>
          {copied ? 'تم النسخ ✓' : 'نسخ'}
        </button>
        <button type="button" className="chip" onClick={share}>
          مشاركة
        </button>
      </div>
      {verse.partial && (
        <p className="note" style={{ textAlign: 'center', marginBottom: 0 }}>
          التلاوة للآية كاملة
        </p>
      )}
      {audioError && (
        <p className="note" style={{ textAlign: 'center', marginBottom: 0 }}>
          تعذّر تشغيل التلاوة — تأكد من اتصالك بالإنترنت وحاول مرة أخرى.
        </p>
      )}
      <audio
        ref={audioRef}
        playsInline
        preload="none"
        onEnded={playNext}
        onError={() => {
          setPlaying(false);
          setAudioError(true);
        }}
      />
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
  speaking,
  onTap,
  onToggleFavorite,
  onSpeak,
}: {
  dhikr: Dhikr;
  doneCount: number;
  isFavorite: boolean;
  speaking: boolean;
  onTap: () => void;
  onToggleFavorite: () => void;
  onSpeak: () => void;
}) {
  const remaining = Math.max(0, dhikr.count - doneCount);
  const finished = remaining === 0;
  return (
    <div className={`dhikr-card${finished ? ' done' : ''}`}>
      <div className="dhikr-head">
        <span className="dhikr-title">{dhikr.title ?? ''}</span>
        <span className="row" style={{ gap: 2 }}>
          <button
            type="button"
            className={`speak-btn${speaking ? ' speaking' : ''}`}
            aria-label={speaking ? 'إيقاف القراءة' : 'استماع للذكر بالصوت الآلي'}
            onClick={onSpeak}
          >
            {speaking ? '⏹' : '🔊'}
          </button>
          <button
            type="button"
            className={`star-btn${isFavorite ? ' fav' : ''}`}
            aria-label={isFavorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
            onClick={onToggleFavorite}
          >
            {isFavorite ? '★' : '☆'}
          </button>
        </span>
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

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function RecordingPlayer({
  category,
  sound,
  updateSound,
  audioRef,
}: {
  category: 'morning' | 'evening';
  sound: SoundSettings;
  updateSound: (patch: Partial<SoundSettings>) => void;
  audioRef: React.RefObject<HTMLAudioElement | null>;
}) {
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(false);
  const src = RECORDINGS[category][sound.reciter];

  // Reset when category or reciter changes
  useEffect(() => {
    const audio = audioRef.current;
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
    setError(false);
    if (audio) {
      audio.pause();
      audio.src = src;
      audio.load();
    }
  }, [src, audioRef]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      stopSpeaking();
      audio
        .play()
        .then(() => setPlaying(true))
        .catch(() => setError(true));
    }
  };

  return (
    <div className="card player-card">
      <div style={{ fontWeight: 800, marginBottom: 8 }}>
        🎧 الاستماع بصوت بشري — {category === 'morning' ? 'أذكار الصباح' : 'أذكار المساء'}{' '}
        كاملة
      </div>
      <div className="row center" style={{ marginBottom: 10 }}>
        {RECITERS.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`chip${sound.reciter === r.id ? ' selected' : ''}`}
            onClick={() => updateSound({ reciter: r.id })}
          >
            {r.label}
          </button>
        ))}
      </div>
      <div className="player-controls">
        <button
          type="button"
          className="play-btn"
          aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل'}
          onClick={toggle}
        >
          {playing ? '⏸' : '▶'}
        </button>
        <span className="player-time">
          {formatTime(current)} / {formatTime(duration)}
        </span>
      </div>
      <input
        type="range"
        className="player-range"
        aria-label="تقديم أو تأخير التسجيل"
        min={0}
        max={duration || 0}
        step={1}
        value={Math.min(current, duration || 0)}
        onChange={(e) => {
          const audio = audioRef.current;
          const t = Number(e.target.value);
          if (audio) audio.currentTime = t;
          setCurrent(t);
        }}
      />
      {error && (
        <p className="note" style={{ marginBottom: 0 }}>
          تعذّر تشغيل التسجيل — تأكد من اتصالك بالإنترنت وحاول مرة أخرى.
        </p>
      )}
      {/* events wired via effect below */}
      <AudioEvents
        audioRef={audioRef}
        onTime={(t, d) => {
          setCurrent(t);
          if (d) setDuration(d);
        }}
        onEnded={() => setPlaying(false)}
        onError={() => setError(true)}
      />
    </div>
  );
}

function AudioEvents({
  audioRef,
  onTime,
  onEnded,
  onError,
}: {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  onTime: (current: number, duration: number) => void;
  onEnded: () => void;
  onError: () => void;
}) {
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const time = () => onTime(audio.currentTime, audio.duration || 0);
    const meta = () => onTime(audio.currentTime, audio.duration || 0);
    audio.addEventListener('timeupdate', time);
    audio.addEventListener('loadedmetadata', meta);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    return () => {
      audio.removeEventListener('timeupdate', time);
      audio.removeEventListener('loadedmetadata', meta);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [audioRef, onTime, onEnded, onError]);
  return null;
}

function AdhkarTab({
  sound,
  updateSound,
}: {
  sound: SoundSettings;
  updateSound: (patch: Partial<SoundSettings>) => void;
}) {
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
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => saveJSON('dhikri:reminders', reminders), [reminders]);
  useEffect(() => saveJSON('dhikri:adhkar-progress', progress), [progress]);

  // stop TTS + recording when leaving the tab / switching category
  useEffect(() => {
    stopSpeaking();
    setSpeakingId(null);
    audioRef.current?.pause();
  }, [openCategory]);
  useEffect(
    () => () => {
      stopSpeaking();
      audioRef.current?.pause();
    },
    [],
  );

  const speakDhikr = (dhikr: Dhikr) => {
    if (speakingId === dhikr.id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    audioRef.current?.pause();
    const ok = speak(dhikr.text, {
      voiceURI: sound.voiceURI,
      rate: sound.rate,
      volume: sound.volume,
      onEnd: () => setSpeakingId((cur) => (cur === dhikr.id ? null : cur)),
    });
    setSpeakingId(ok ? dhikr.id : null);
  };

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
              {IOS_LIMITS_NOTE}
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
          {(openCategory === 'morning' || openCategory === 'evening') && (
            <RecordingPlayer
              category={openCategory}
              sound={sound}
              updateSound={updateSound}
              audioRef={audioRef}
            />
          )}
          {(openCategory === 'sleep' || openCategory === 'after-prayer') && (
            <div className="card">
              <p className="note" style={{ margin: 0 }}>
                لا يوجد تسجيل بشري مضاف لهذا القسم بعد — الصوت الآلي متاح بزر 🔊
              </p>
            </div>
          )}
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
              speaking={speakingId === dhikr.id}
              onTap={() => tapDhikr(dhikr)}
              onToggleFavorite={() => toggleFavorite(dhikr.id)}
              onSpeak={() => speakDhikr(dhikr)}
            />
          ))}
        </>
      )}

      {/* single shared audio element for human recordings */}
      <audio ref={audioRef} playsInline preload="none" />
    </div>
  );
}

/* ============================== Prayer times ============================== */

type MethodId =
  | 'NorthAmerica'
  | 'MuslimWorldLeague'
  | 'Egyptian'
  | 'UmmAlQura'
  | 'Karachi'
  | 'Dubai'
  | 'Kuwait'
  | 'Qatar'
  | 'Turkey';

interface PrayerSettings {
  lat: number;
  lng: number;
  label: string;
  method: MethodId;
  madhab: 'Shafi' | 'Hanafi';
}

const DEFAULT_PRAYER: PrayerSettings = {
  lat: 40.3366,
  lng: -76.4249,
  label: 'لبنان، بنسلفانيا (افتراضي)',
  method: 'NorthAmerica',
  madhab: 'Shafi',
};

const CITY_PRESETS: { name: string; lat: number; lng: number }[] = [
  { name: 'لبنان، بنسلفانيا', lat: 40.3366, lng: -76.4249 },
  { name: 'نيويورك', lat: 40.7128, lng: -74.006 },
  { name: 'القاهرة', lat: 30.0444, lng: 31.2357 },
  { name: 'الإسكندرية', lat: 31.2001, lng: 29.9187 },
  { name: 'مكة المكرمة', lat: 21.4225, lng: 39.8262 },
  { name: 'المدينة المنورة', lat: 24.4672, lng: 39.6111 },
  { name: 'الرياض', lat: 24.7136, lng: 46.6753 },
  { name: 'دبي', lat: 25.2048, lng: 55.2708 },
  { name: 'لندن', lat: 51.5074, lng: -0.1278 },
  { name: 'تورونتو', lat: 43.6532, lng: -79.3832 },
];

const METHODS: { id: MethodId; label: string }[] = [
  { id: 'NorthAmerica', label: 'أمريكا الشمالية ISNA' },
  { id: 'MuslimWorldLeague', label: 'رابطة العالم الإسلامي' },
  { id: 'Egyptian', label: 'الهيئة المصرية العامة للمساحة' },
  { id: 'UmmAlQura', label: 'أم القرى' },
  { id: 'Karachi', label: 'كراتشي' },
  { id: 'Dubai', label: 'دبي' },
  { id: 'Kuwait', label: 'الكويت' },
  { id: 'Qatar', label: 'قطر' },
  { id: 'Turkey', label: 'تركيا' },
];

const PRAYER_NAMES = ['الفجر', 'الشروق', 'الظهر', 'العصر', 'المغرب', 'العشاء'] as const;

function computePrayerTimes(p: PrayerSettings, date: Date): Date[] {
  const params = CalculationMethod[p.method]();
  params.madhab = p.madhab === 'Hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  const times = new PrayerTimes(new Coordinates(p.lat, p.lng), date, params);
  return [times.fajr, times.sunrise, times.dhuhr, times.asr, times.maghrib, times.isha];
}

function formatPrayerTime(d: Date): string {
  let h = d.getHours();
  const suffix = h < 12 ? 'ص' : 'م';
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${suffix}`;
}

function PrayerTab() {
  const [prayer, setPrayer] = useState<PrayerSettings>(() =>
    loadJSON('dhikri:prayer', DEFAULT_PRAYER),
  );
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [manualLat, setManualLat] = useState(String(prayer.lat));
  const [manualLng, setManualLng] = useState(String(prayer.lng));
  const now = useNow(1000);

  useEffect(() => saveJSON('dhikri:prayer', prayer), [prayer]);

  const patch = (p: Partial<PrayerSettings>) =>
    setPrayer((prev) => ({ ...prev, ...p }));

  const useMyLocation = () => {
    if (!('geolocation' in navigator)) {
      setLocationError('تحديد الموقع غير مدعوم على هذا المتصفح — اختر مدينتك يدويًا.');
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        setManualLat(String(lat));
        setManualLng(String(lng));
        patch({ lat, lng, label: 'موقعي الحالي' });
      },
      () => {
        setLocating(false);
        setLocationError(
          'لم نتمكن من الحصول على موقعك — ربما رفضت الإذن. يمكنك اختيار مدينتك يدويًا من القائمة أو إدخال الإحداثيات.',
        );
      },
      { timeout: 15000 },
    );
  };

  const saveManual = () => {
    const lat = Number(manualLat);
    const lng = Number(manualLng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      setLocationError('إحداثيات غير صحيحة — خط العرض بين -90 و90 وخط الطول بين -180 و180.');
      return;
    }
    setLocationError(null);
    patch({ lat, lng, label: 'موقع يدوي' });
  };

  const todayTimes = useMemo(
    () => computePrayerTimes(prayer, now),
    // recompute when settings or calendar day change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prayer, now.getDate(), now.getMonth(), now.getFullYear()],
  );

  // next prayer (after Isha -> tomorrow's Fajr)
  let nextIndex = todayTimes.findIndex((t) => t.getTime() > now.getTime());
  let nextTime: Date;
  let nextName: string;
  if (nextIndex === -1) {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    nextTime = computePrayerTimes(prayer, tomorrow)[0];
    nextName = 'الفجر';
    nextIndex = 0;
  } else {
    nextTime = todayTimes[nextIndex];
    nextName = PRAYER_NAMES[nextIndex];
  }
  const countdown = formatHMS(nextTime.getTime() - now.getTime());

  return (
    <div>
      <h2 className="section-title">مواقيت الصلاة</h2>

      <div className="card" style={{ textAlign: 'center' }}>
        <div className="weekday" style={{ marginTop: 0 }}>
          {WEEKDAYS[now.getDay()]}
        </div>
        <div className="date-line">
          {now.getDate()} {MONTHS[now.getMonth()]} {now.getFullYear()} م
        </div>
        <div className="date-line hijri">{hijriDate(now)}</div>
        <div className="note" style={{ marginTop: 6 }}>
          📍 {prayer.label}
        </div>
        <div className="next-prayer">
          الصلاة القادمة: {nextName} — بعد{' '}
          <span className="countdown" dir="ltr">
            {countdown}
          </span>
        </div>
      </div>

      <div className="card prayer-list">
        {PRAYER_NAMES.map((name, i) => (
          <div
            key={name}
            className={`prayer-row${i === nextIndex ? ' next' : ''}`}
          >
            <span>{name}</span>
            <span className="prayer-time">{formatPrayerTime(todayTimes[i])}</span>
          </div>
        ))}
      </div>

      <div className="card">
        <div style={{ fontWeight: 800, marginBottom: 4 }}>الموقع وطريقة الحساب</div>
        <div className="row center" style={{ margin: '10px 0' }}>
          <button
            type="button"
            className="btn primary"
            onClick={useMyLocation}
            disabled={locating}
          >
            {locating ? 'جارٍ تحديد الموقع…' : '📍 استخدام موقعي الحالي'}
          </button>
        </div>
        {locationError && (
          <p className="note" role="alert">
            {locationError}
          </p>
        )}
        <div className="switch-row">
          <span className="label">المدينة</span>
          <select
            aria-label="اختيار المدينة"
            value={CITY_PRESETS.find((c) => c.name === prayer.label)?.name ?? ''}
            onChange={(e) => {
              const city = CITY_PRESETS.find((c) => c.name === e.target.value);
              if (!city) return;
              setManualLat(String(city.lat));
              setManualLng(String(city.lng));
              setLocationError(null);
              patch({ lat: city.lat, lng: city.lng, label: city.name });
            }}
          >
            <option value="" disabled>
              اختر مدينة
            </option>
            {CITY_PRESETS.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="switch-row">
          <span className="label">طريقة الحساب</span>
          <select
            aria-label="طريقة الحساب"
            value={prayer.method}
            onChange={(e) => patch({ method: e.target.value as MethodId })}
            style={{ maxWidth: '58%' }}
          >
            {METHODS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div className="switch-row">
          <span className="label">مذهب حساب العصر</span>
          <span className="row">
            <button
              type="button"
              className={`chip${prayer.madhab === 'Shafi' ? ' selected' : ''}`}
              onClick={() => patch({ madhab: 'Shafi' })}
            >
              شافعي/مالكي/حنبلي
            </button>
            <button
              type="button"
              className={`chip${prayer.madhab === 'Hanafi' ? ' selected' : ''}`}
              onClick={() => patch({ madhab: 'Hanafi' })}
            >
              حنفي
            </button>
          </span>
        </div>
        <div className="switch-row">
          <span className="label">إحداثيات يدوية</span>
          <span className="row">
            <input
              type="number"
              step="any"
              aria-label="خط العرض"
              value={manualLat}
              onChange={(e) => setManualLat(e.target.value)}
              style={{ width: 96 }}
              dir="ltr"
            />
            <input
              type="number"
              step="any"
              aria-label="خط الطول"
              value={manualLng}
              onChange={(e) => setManualLng(e.target.value)}
              style={{ width: 96 }}
              dir="ltr"
            />
            <button type="button" className="chip" onClick={saveManual}>
              حفظ
            </button>
          </span>
        </div>
        <p className="note" style={{ marginBottom: 0 }}>
          المواقيت محسوبة فلكيًا وقد تختلف دقائق عن الجهة المحلية حسب طريقة الحساب.
          موقعك لا يغادر جهازك أبدًا — الحساب يتم محليًا بالكامل.
        </p>
      </div>
    </div>
  );
}

/* ============================== Settings ============================== */

function SettingsTab({
  settings,
  updateSettings,
  sound,
  updateSound,
}: {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  sound: SoundSettings;
  updateSound: (patch: Partial<SoundSettings>) => void;
}) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => getArabicVoices());
  const [testing, setTesting] = useState(false);
  const [permission, setPermission] = useState<string>(() =>
    'Notification' in window ? Notification.permission : 'unsupported',
  );

  useEffect(() => {
    const refresh = () => setVoices(getArabicVoices());
    refresh();
    return onVoicesChanged(refresh);
  }, []);

  const testVoice = () => {
    if (testing) {
      stopSpeaking();
      setTesting(false);
      return;
    }
    const ok = speak('سبحان الله وبحمده', {
      voiceURI: sound.voiceURI,
      rate: sound.rate,
      volume: sound.volume,
      onEnd: () => setTesting(false),
    });
    setTesting(ok);
  };

  const enableNotifications = async () => {
    if (!('Notification' in window)) {
      setPermission('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
    } catch {
      setPermission(Notification.permission);
    }
  };

  const testNotification = () => {
    void showSystemNotification('سبحان الله وبحمده');
  };

  const permissionLabel =
    permission === 'granted'
      ? 'مفعّلة ✓'
      : permission === 'denied'
        ? 'مرفوضة — فعّلها من إعدادات الجهاز'
        : permission === 'unsupported'
          ? 'غير مدعومة على هذا المتصفح'
          : 'غير مفعّلة بعد';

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
        <div style={{ fontWeight: 800, marginBottom: 4 }}>الصوت</div>
        <div className="switch-row">
          <span className="label">التذكير الصوتي</span>
          <Switch
            label="التذكير الصوتي"
            on={sound.voiceReminders}
            onChange={(v) => updateSound({ voiceReminders: v })}
          />
        </div>
        {!speechSupported() ? (
          <p className="note">الصوت الآلي غير مدعوم على هذا المتصفح.</p>
        ) : voices.length === 0 ? (
          <p className="note">لا يوجد صوت عربي متاح على هذا الجهاز</p>
        ) : (
          <div className="switch-row">
            <span className="label">الصوت العربي</span>
            <select
              aria-label="اختيار الصوت العربي"
              value={sound.voiceURI}
              onChange={(e) => updateSound({ voiceURI: e.target.value })}
              style={{ maxWidth: '58%' }}
            >
              <option value="">الافتراضي</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="switch-row">
          <span className="label">سرعة القراءة</span>
          <span className="row" style={{ flex: 1, justifyContent: 'flex-end' }}>
            <input
              type="range"
              className="slider"
              aria-label="سرعة القراءة"
              min={0.5}
              max={1.5}
              step={0.1}
              value={sound.rate}
              onChange={(e) => updateSound({ rate: Number(e.target.value) })}
            />
            <span className="slider-value">{sound.rate.toFixed(1)}</span>
          </span>
        </div>
        <div className="switch-row">
          <span className="label">مستوى الصوت</span>
          <span className="row" style={{ flex: 1, justifyContent: 'flex-end' }}>
            <input
              type="range"
              className="slider"
              aria-label="مستوى الصوت"
              min={0}
              max={1}
              step={0.1}
              value={sound.volume}
              onChange={(e) => updateSound({ volume: Number(e.target.value) })}
            />
            <span className="slider-value">{Math.round(sound.volume * 100)}%</span>
          </span>
        </div>
        <div className="row center" style={{ marginTop: 12 }}>
          <button type="button" className="btn primary" onClick={testVoice}>
            {testing ? '⏹ إيقاف' : '🔊 تجربة الصوت'}
          </button>
        </div>
      </div>

      <div className="card">
        <div style={{ fontWeight: 800, marginBottom: 4 }}>الإشعارات</div>
        <div className="switch-row">
          <span className="label">حالة الإشعارات</span>
          <span style={{ fontWeight: 700 }}>{permissionLabel}</span>
        </div>
        <div className="row center" style={{ marginTop: 12 }}>
          {permission !== 'granted' && permission !== 'unsupported' && (
            <button type="button" className="btn primary" onClick={enableNotifications}>
              تفعيل الإشعارات
            </button>
          )}
          {permission === 'granted' && (
            <button type="button" className="btn" onClick={testNotification}>
              إشعار تجريبي
            </button>
          )}
        </div>
        <p className="note" style={{ marginBottom: 0 }}>
          {IOS_LIMITS_NOTE}
        </p>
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
          في الخلفية خاضع لقيود نظام iOS، لذلك تعمل الإشعارات والتذكير الصوتي أثناء
          فتح التطبيق.
        </p>
        <p className="note" style={{ marginBottom: 0 }}>
          وضع الشحن يعرض ساعة كبيرة أثناء الشحن، ومنع إطفاء الشاشة يعمل أثناء فتح
          التطبيق فقط، ولا يمكن فرض ظهور التطبيق فوق شاشة القفل.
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
  const [sound, setSound] = useState<SoundSettings>(() =>
    loadJSON('dhikri:sound', DEFAULT_SOUND),
  );
  const [toast, setToast] = useState<string | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [systemDark, setSystemDark] = useState<boolean>(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  );
  const soundRef = useRef(sound);
  soundRef.current = sound;

  // 'auto' theme follows the device appearance
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const effectiveTheme: Exclude<ThemeId, 'auto'> =
    settings.theme === 'auto' ? (systemDark ? 'night' : 'emerald') : settings.theme;

  // new service worker took control — offer tap-to-update (no auto-reload)
  useEffect(() => {
    const onUpdate = () => setUpdateReady(true);
    window.addEventListener('dhikri:sw-update', onUpdate);
    return () => window.removeEventListener('dhikri:sw-update', onUpdate);
  }, []);

  useEffect(() => saveJSON('dhikri:settings', settings), [settings]);
  useEffect(() => saveJSON('dhikri:sound', sound), [sound]);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => setSettings((prev) => ({ ...prev, ...patch })),
    [],
  );
  const updateSound = useCallback(
    (patch: Partial<SoundSettings>) => setSound((prev) => ({ ...prev, ...patch })),
    [],
  );

  // ---- Reminder scheduler (in-app; iOS limits background execution) ----
  useEffect(() => {
    const check = () => {
      const reminders = loadJSON('dhikri:reminders', DEFAULT_REMINDERS);
      const now = new Date();
      const day = todayKey(now);
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const minute = now.getMinutes();

      const due: { key: string; body: string }[] = [];
      if (reminders.hourly && minute === 0) {
        due.push({ key: `hourly:${day}T${hh}`, body: reminders.hourlyDhikr });
      }
      if (reminders.salawatHalfHour && (minute === 0 || minute === 30)) {
        due.push({
          key: `salawat:${day}T${hh}:${mm}`,
          body: 'اللهم صلِّ وسلم على نبينا محمد ﷺ',
        });
      }
      if (reminders.morning && `${hh}:${mm}` === reminders.morningTime) {
        due.push({ key: `morning:${day}`, body: 'وقت أذكار الصباح' });
      }
      if (reminders.evening && `${hh}:${mm}` === reminders.eveningTime) {
        due.push({ key: `evening:${day}`, body: 'وقت أذكار المساء' });
      }
      if (due.length === 0) return;

      const lastFired = loadJSON<Record<string, boolean>>('dhikri:last-fired', {});
      const fresh = due.filter((d) => !lastFired[d.key]);
      if (fresh.length === 0) return;

      // persist dedupe keys, pruned to today
      const pruned: Record<string, boolean> = {};
      for (const k of Object.keys(lastFired)) {
        if (k.includes(day)) pruned[k] = true;
      }
      for (const d of fresh) pruned[d.key] = true;
      saveJSON('dhikri:last-fired', pruned);

      // system notification via service worker when possible,
      // otherwise the in-app toast covers it
      void (async () => {
        let notified = false;
        for (const d of fresh) {
          notified = (await showSystemNotification(d.body)) || notified;
        }
        if (!notified) setToast(fresh.map((d) => d.body).join(' • '));
      })();
      vibrate([120, 60, 120]);

      const s = soundRef.current;
      if (s.voiceReminders) {
        // speak sequentially when several reminders are due together
        const speakNext = (i: number) => {
          if (i >= fresh.length) return;
          speak(fresh[i].body, {
            voiceURI: s.voiceURI,
            rate: s.rate,
            volume: s.volume,
            onEnd: () => speakNext(i + 1),
          });
        };
        speakNext(0);
      }
    };

    check();
    const id = setInterval(check, 20_000);
    return () => clearInterval(id);
  }, []);

  // toast auto-dismiss
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 10_000);
    return () => clearTimeout(id);
  }, [toast]);

  return (
    <div className="app" data-theme={effectiveTheme}>
      {updateReady && (
        <button
          type="button"
          className="update-banner"
          onClick={() => window.location.reload()}
        >
          يوجد تحديث جديد — اضغط للتحديث
        </button>
      )}
      {toast && (
        <div className="toast" role="alert">
          <span>🔔 {toast}</span>
          <button type="button" aria-label="إغلاق التنبيه" onClick={() => setToast(null)}>
            ✕
          </button>
        </div>
      )}
      <main className="screen">
        {tab === 'home' && (
          <Home settings={settings} updateSettings={updateSettings} sound={sound} />
        )}
        {tab === 'adhkar' && <AdhkarTab sound={sound} updateSound={updateSound} />}
        {tab === 'tasbih' && <TasbihTab />}
        {tab === 'prayer' && <PrayerTab />}
        {tab === 'settings' && (
          <SettingsTab
            settings={settings}
            updateSettings={updateSettings}
            sound={sound}
            updateSound={updateSound}
          />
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
