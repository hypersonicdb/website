import { useEffect, useRef, useState } from 'react';
import './context-search.css';

const fields = ['location', 'venue', 'landscape', 'weather'];
const levels = [86, 51, 24, 0];
const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (n: number) => Math.min(1, Math.max(0, n));

// Each station constricts the stream when the search reaches it.
function ribbon(lane: number, step: number) {
  const edge = (i: number) => levels[i] + (86 - levels[i]) * .55 * clamp(i - step);
  const y = (i: number) => 110 + edge(i) * lane;
  let path = 'M0 ' + y(0);
  for (let i = 0; i < 3; i++) {
    const wave = Math.sin(lane * 5 + i * 2) * 17;
    path += ` C${300*i+115} ${y(i)+wave} ${300*i+185} ${y(i+1)-wave} ${300*i+300} ${y(i+1)}`;
  }
  return path;
}

interface Props { lines: string[][]; views: string[][]; control: string }

export default function ContextSearch({ lines, views, control }: Props) {
  const stages = views.map(([label, result, detail], i) => ({
    label, detail, result, count: parseInt(result.replace(',', ''), 10),
    query: views.slice(0, i + 1).map(v => v[0]).join(', '),
    context: fields.slice(0, i + 1).join(', '),
  }));
  const root = useRef<HTMLDivElement>(null);
  const manual = useRef(false);
  const [selected, select] = useState(0);
  const [display, setDisplay] = useState({ ...stages[0], step: 0, settled: true });
  const current = useRef(display);
  const target = stages[selected];

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (manual.current || selected === views.length - 1 || motion.matches || !('IntersectionObserver' in window)) return;
    let timer = 0;
    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (!entry.isIntersecting || entry.intersectionRatio < .55) return;
      function advance() {
        if (manual.current || motion.matches) return;
        select(i => Math.min(i + 1, views.length - 1));
      }
      timer = window.setTimeout(advance, 2600);
    }, { threshold: [.55] });
    observer.observe(root.current!);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [selected, views.length]);

  useEffect(() => {
    const before = current.current;
    const start = performance.now();
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    function tick(now: number) {
      const t = motion.matches || before.step === selected && before.settled
        ? 1 : clamp((now - start) / 940);
      const progress = ease(clamp((t - .2) / .8));
      const type = (a: string, b: string) => (a.length > b.length ? a : b)
        .slice(0, Math.round(a.length + (b.length - a.length) * clamp(t / .48)));
      const next = {
        ...target, settled: t === 1,
        step: before.step + (selected - before.step) * progress,
        count: Math.round(before.count + (target.count - before.count) * progress),
        query: type(before.query, target.query), context: type(before.context, target.context),
      };
      current.current = next;
      setDisplay(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    tick(start);
    return () => cancelAnimationFrame(frame);
  }, [selected]);

  const found = selected === stages.length - 1 && display.step === selected && display.settled;
  return <div ref={root} className="explorer clue-search">
    <h3>{control}</h3>
    <div className="clue-pair">
      <div className="clue-chat" aria-label="Conversation" role="group" aria-live="polite">
        {lines.map(([speaker, text], i) => {
          if (i < selected - 1 || i > selected || (i === 3 && !found)) return null;
          const message = i === 2 && selected === 2 ? text.split('.')[0] + '.' : text;
          const phrase = ['Italy', 'restaurant', 'By the lake', 'raining'][selected];
          const offset = message.indexOf(phrase);
          return <div key={i} className={speaker === 'Your AI' ? 'clue-ai' : ''}>
            <strong>{speaker}</strong>
            <p>{offset < 0 ? message : <>{message.slice(0, offset)}<mark>{phrase}</mark>{message.slice(offset + phrase.length)}</>}</p>
          </div>;
        })}
      </div>
      <div className="clue-code">
        <div className="clue-heading">
          <strong>AQL · Search by context</strong>
          <span>{selected + 1} {selected === 0 ? 'clue' : 'clues'}</span>
        </div>
        <ul aria-label="Selected clues">
          {stages.map(({ label }, i) => <li key={label} aria-hidden={i > selected}
            className={i === selected ? 'latest' : ''}>{label}</li>)}
        </ul>
        <div className="clue-syntax">
          <code aria-hidden="true"><b>SEARCH</b> "{stages[stages.length - 1].query}"<br/><b>IN CONTEXT</b> [ {fields.join(', ')} ]</code>
          <code><b>SEARCH</b> "{display.query}"<br/><b>IN CONTEXT</b> [ {display.context} ]</code>
        </div>
      </div>
    </div>
    <div className="clue-flow" role="group" aria-label={control}>
      <div className="clue-stream" aria-hidden="true">
        <svg viewBox="0 0 900 220" preserveAspectRatio="none">
          <defs>
            <linearGradient id="clue-gradient">
              <stop stopColor="#b273d7"/><stop offset=".52" stopColor="#8335bc"/><stop offset="1" stopColor="#af338f"/>
            </linearGradient>
          </defs>
          {Array.from({ length: 19 }, (_, i) =>
            <path key={i} d={ribbon((i-9)/9, display.step)} fill="none" stroke="url(#clue-gradient)"
              strokeWidth={i % 3 ? 2 : 9} opacity={i % 3 ? .38 : .14}/>)}
        </svg>
        <i style={{ left: display.step / 3 * 100 + '%' }} />
      </div>
      {stages.map(({label, result}, i) =>
        <button key={label} type="button" className={i <= selected ? 'applied' : ''}
          aria-pressed={i === selected}
          onPointerEnter={event => { if (event.pointerType === 'mouse') event.currentTarget.click(); }}
          onClick={() => { manual.current = true; select(i); }}>
          <span>{label}</span><i aria-hidden="true" /><small>{result}</small>
        </button>)}
    </div>
    <div className="clue-result" aria-live="polite" aria-busy={!display.settled}>
      {found ? <div className="clue-found">
        <strong>1 memory found</strong>
        <h3>La Terrazza, Bellagio</h3>
        <p>Lake Como · Last September</p>
      </div> : <div>
        <h3>{display.count.toLocaleString('en-US')} {display.count === 1 ? 'memory' : 'memories'}</h3>
        <p>{display.settled ? target.detail : ''}</p>
      </div>}
    </div>
    <small>Each clue builds on the last. SEARCH ranks matches by relevance. Counts and context types are illustrative.</small>
  </div>;
}
