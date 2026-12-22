import { useLayoutEffect, useEffect, useRef, useState, type CSSProperties } from 'react';

// UTC calendar days keep the selected date independent of the browser's time zone.
const dayMs = 86_400_000;
const toDay = (iso: string) => Date.parse(iso) / dayMs;
const formatDay = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);

const changes = [
  { day: toDay('2016-03-08'), label: 'London', values: { City: 'London', Hair: 'Long blonde' } },
  { day: toDay('2017-05-15'), label: 'Intern', values: { Role: 'Design intern' } },
  { day: toDay('2018-06-11'), label: 'Junior designer', values: { Role: 'Junior designer' } },
  { day: toDay('2019-04-23'), label: 'Designer', values: { Role: 'Designer' } },
  { day: toDay('2020-07-14'), label: 'Senior designer', values: { Role: 'Senior designer' } },
  { day: toDay('2021-09-03'), label: 'Paris', values: { City: 'Paris' } },
  { day: toDay('2023-02-20'), label: 'Design lead', values: { Role: 'Design lead' } },
  { day: toDay('2024-04-16'), label: 'Art director', values: { Role: 'Art director' } },
  { day: toDay('2025-08-27'), label: 'Short hair', values: { Hair: 'Short' } },
  { day: toDay('2026-06-12'), label: 'Milan', values: { City: 'Milan' } },
];
const defaultDay = toDay('2020-07-14');
const first = changes[0].day;
const last = changes[changes.length - 1].day;
const fraction = (day: number) => (day - first) / (last - first);
const bend = 45;

// The cubic's evenly spaced x controls make its parameter equal to elapsed time.
function position(day: number) {
  const t = fraction(day);
  return { left: t * 100 + '%', top: (50 + 3 * bend * t * (1 - t) * (2 * t - 1)) + '%' };
}

function stateAt(day: number) {
  const state = new Map<string, { value: string; since: number }>();
  for (const change of changes) {
    if (change.day > day) break;
    for (const [key, value] of Object.entries(change.values)) {
      state.set(key, { value, since: change.day });
    }
  }
  return state;
}

export default function AnnaTimeline() {
  const [day, setDay] = useState(defaultDay);
  const panel = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const stopIntro = useRef(() => {});
  const state = stateAt(day);
  const date = formatDay(day);
  const [changed, setChanged] = useState<string[]>([]);
  const [playing, setPlaying] = useState(false);

  useLayoutEffect(() => {
    if (!changed.length) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const inverted = {
      backgroundColor: 'var(--accent)',
      color: 'var(--bg)',
      transform: reduced ? 'none' : 'scale(1.08)',
    };
    const datePulse = rail.current?.querySelector('[data-date]')?.animate([
      { offset: 0 },
      { ...inverted, offset: .18 },
      { ...inverted, offset: .62 },
      { offset: 1 },
    ], { duration: 420 });
    if (reduced) return () => datePulse?.cancel();
    const flights: Animation[] = [];
    for (const key of changed) {
      const target = panel.current?.querySelector<HTMLElement>(`[data-field="${key}"]`);
      const source = rail.current?.querySelector<HTMLElement>(`[data-day="${target?.dataset.since}"]`);
      if (!target || !source) continue;
      const label = source.querySelector('span')!;
      const from = (label.offsetWidth ? label : source).getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const x = from.left + from.width / 2 - to.left - to.width / 2;
      const y = from.top + from.height / 2 - to.top - to.height / 2;
      flights.push(target.animate([
        { transform: `translate(${x}px, ${y}px) scale(.9)`, opacity: .7 },
        { transform: `translate(${x * .45}px, ${y * .65}px) scale(1.12)`,
          boxShadow: '0 0 20px #dc94ff99', opacity: 1, offset: .48 },
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      ], { duration: 380, easing: 'cubic-bezier(.33,0,.24,1)' }));
    }
    const pulse = panel.current?.animate([
      { transform: 'scale(1)' },
      {
        offset: .35,
        transform: 'scale(1.045)',
        boxShadow: '0 0 0 1px #efc9ffbd, 0 0 28px #d687ff85, 0 0 64px #ba57f348',
      },
      { transform: 'scale(1)' },
    ], { delay: flights.length ? 320 : 0, duration: 420, easing: 'ease-out' });
    return () => {
      flights.forEach(flight => flight.cancel());
      datePulse?.cancel();
      pulse?.cancel();
    };
  }, [changed]);

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) return;
    const element = rail.current!;
    let frame = 0;
    let previous = first;
    setDay(first);

    function stop() {
      window.removeEventListener('scroll', checkVisibility);
      window.removeEventListener('resize', checkVisibility);
      motion.removeEventListener('change', finish);
      cancelAnimationFrame(frame);
    }
    function finish() {
      stop();
      setDay(defaultDay);
      setPlaying(false);
    }
    function checkVisibility() {
      const { top, bottom, height } = element.getBoundingClientRect();
      // On short screens wait until the rail fills the viewport.
      if (Math.min(bottom, innerHeight) - Math.max(top, 0) < Math.min(height, innerHeight) - 1) return;
      window.removeEventListener('scroll', checkVisibility);
      window.removeEventListener('resize', checkVisibility);
      setPlaying(true);
      const start = performance.now();
      function tick(now: number) {
        const t = Math.min(1, Math.max(0, (now - start) / 3600));
        const next = Math.round(first + (defaultDay - first) * t * t * (3 - 2 * t));
        for (const change of changes) {
          if (previous < change.day && change.day <= next) setChanged(Object.keys(change.values));
        }
        previous = next;
        setDay(next);
        if (t < 1) frame = requestAnimationFrame(tick);
        else finish();
      }
      frame = requestAnimationFrame(tick);
    }
    stopIntro.current = () => { stop(); setPlaying(false); };
    motion.addEventListener('change', finish);
    window.addEventListener('scroll', checkVisibility, { passive: true });
    window.addEventListener('resize', checkVisibility);
    checkVisibility();
    return stop;
  }, []);

  function moveTo(nextDay: number) {
    stopIntro.current();
    const next = stateAt(nextDay);
    const keys = ['City', 'Hair', 'Role'].filter(key => state.get(key)?.value !== next.get(key)?.value);
    if (keys.length) setChanged(keys);
    setDay(nextDay);
  }
  return <div className="explorer anna-time">
    <h3>Every entity has a history in <span className="brand"><b>Hyper</b>Sonic</span>.</h3>
    <p>HyperSonic keeps a complete history of every change and connects the details so you can see what happened, when it happened, and how things looked at any point in time.</p>
    <div ref={rail} className="time-rail" onPointerDown={() => stopIntro.current()}
      onKeyDown={() => stopIntro.current()} style={{ '--cursor': position(day).left, '--focus-y': position(day).top } as CSSProperties}>
      <div className="time-query">
        <code><b>FIND ENTITY</b> person <b>AS OF</b> <span data-date>"{date}"</span><br/><b>WHERE</b> name = "Anna"</code>
      </div>
      <div className="time-track" onPointerMove={event => {
        if (event.pointerType !== 'mouse' || event.buttons || (event.target as Element).closest('button')) return;
        const { left, width } = event.currentTarget.getBoundingClientRect();
        const progress = Math.max(0, Math.min(1, (event.clientX - left) / width));
        moveTo(first + Math.round(progress * (last - first)));
      }}>
        <svg viewBox="0 0 900 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="anna-ink">
              <stop stopColor="#b879e8"/><stop offset=".55" stopColor="#efc9ff"/><stop offset="1" stopColor="#f29dcc"/>
            </linearGradient>
            <clipPath id="anna-past"><rect width={900 * fraction(day)} height="100"/></clipPath>
          </defs>
          <defs><path id="anna-line" d={`M0 50 C300 ${50 - bend} 600 ${50 + bend} 900 50`} fill="none" vectorEffect="non-scaling-stroke" strokeWidth="5"/></defs>
          <use href="#anna-line" stroke="#584361"/>
          <use href="#anna-line" stroke="url(#anna-ink)" clipPath="url(#anna-past)"/>
        </svg>
        <div className="time-marker" aria-hidden="true">
          <span className="time-glow" />
          <i />
        </div>
        {changes.map(({day: at, label}, i) =>
          <div key={at} style={{ left: position(at).left, '--dot': position(at).top } as CSSProperties} className={'time-stop ' + (at > day ? 'future' : '')}>
            <button type="button" data-day={at} className={i % 2 ? 'below' : 'above'} aria-label={formatDay(at) + ' · ' + label} aria-pressed={day === at}
              onPointerEnter={event => { if (event.pointerType === 'mouse') moveTo(at); }}
              onClick={() => moveTo(at)}>{formatDay(at).slice(0, 4)}<span>{label}</span></button>
          </div>)}
        <input type="range" min={first} max={last} step="1" value={day}
          aria-label="Anna’s properties as of" aria-valuetext={date}
          onChange={e => moveTo(e.currentTarget.valueAsNumber)} />
      </div>
      <div ref={panel} className="matches" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
        <strong>Anna · {day === last ? 'Latest known state' : 'As of ' + date}</strong>
        <dl>{['City', 'Hair', 'Role'].map(key => {
          const entry = state.get(key);
          return <div key={key}><dt>{key}</dt>
            <dd><span data-field={key} data-since={entry?.since} className={changed.includes(key) ? 'changed' : undefined}>{entry?.value ?? 'Unknown'}</span></dd>
            <dd>{entry ? 'from ' + formatDay(entry.since).slice(0, 4) : '—'}</dd></div>;
        })}</dl>
      </div>
    </div>
  </div>;
}
