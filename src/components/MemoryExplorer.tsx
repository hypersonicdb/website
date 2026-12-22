import { useEffect, useRef, useState } from 'react';
import { Shape, Vector2 } from 'three';
import './memory-explorer.css';

const verticalScale = .75;
const nodes = ([
  ['Sarah', 238, 210], ['David', 411, 188], ['Maya', 320, 300],
  ['Studio 4', 309, 90], ['Noah', 137, 147], ['Café Luna', 88, 65],
  ['Train 82', 502, 94], ['Milan', 604, 137],
  ['Leo', 474, 326], ['Jazz Club', 579, 272],
  ['Anna', 207, 370], ['La Terrazza', 93, 316],
] as const).map(([name, x, y]) => [name, x, y * verticalScale] as const);
// Illustrative property values for the interactive example.
const profiles = {
  Sarah: ['Person', { surname: 'Bennett', age: 32, city: 'London' }],
  David: ['Person', { surname: 'Morgan', age: 34, city: 'London' }],
  Maya: ['Person', { surname: 'Patel', age: 29, city: 'London' }],
  Noah: ['Person', { surname: 'Brooks', age: 31, city: 'London' }],
  Anna: ['Person', { surname: 'Rossi', age: 36, city: 'Paris' }],
  Leo: ['Person', { surname: 'Martin', age: 28, city: 'Paris' }],
  'Studio 4': ['Venue', { category: 'Meeting room', city: 'London', seats: 8 }],
  'Café Luna': ['Venue', { category: 'Café', city: 'London' }],
  'Train 82': ['Train', { origin: 'Turin', destination: 'Milan' }],
  Milan: ['City', { region: 'Lombardy', country: 'Italy' }],
  'Jazz Club': ['Venue', { category: 'Music club', city: 'Paris' }],
  'La Terrazza': ['Venue', { category: 'Restaurant', city: 'Bellagio' }],
} as const;

function EntityProperties({ index }: { index: number }) {
  const [name] = nodes[index];
  const [type, properties] = profiles[name];
  return <div className="entity-properties">
    <strong>{type}</strong>
    <dl>{Object.entries({ name, ...properties }).map(([key, value]) =>
      <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
  </div>;
}

const events = [
  { title: 'Team meeting', color: '#ac70d3', source: 'Meeting notes · Trip planning', ids: [0,3,1,2], text: 'Sarah, David and Maya met in Studio 4 to plan a trip.' },
  { title: 'Coffee', color: '#df87b8', source: 'Chat · Sarah and Noah', ids: [5,4,0], text: 'Sarah met Noah for coffee at Café Luna.' },
  { title: 'Train journey', color: '#8977d4', source: 'Train ticket · Milan', ids: [1,6,7], text: 'David took train 82 to Milan.' },
  { title: 'Concert', color: '#c15da5', source: 'Calendar · Jazz Club', ids: [2,8,9], text: 'Maya joined Leo for a concert at the Jazz Club.' },
  { title: 'Dinner', color: '#9764aa', source: 'Diary · Dinner with Anna', ids: [11,10,2], text: 'Anna and Maya had dinner at La Terrazza.' },
];
const width = 680, height = 450 * verticalScale;
const positions = nodes.map(([, x, y]) => new Vector2(x, y));

// Keep circular arcs around the dots. Join them with tangent Bézier curves.
function contour(ids: number[], radius: number) {
  const shape = new Shape();
  const points = ids.map(id => positions[id]);
  const path = [...points, ...points.slice(1, -1).reverse()];
  const opening = Math.PI / 5;
  const direction = (a: Vector2, b: Vector2) => Math.atan2(b.y - a.y, b.x - a.x);
  const onCircle = (p: Vector2, angle: number) =>
    new Vector2(p.x + radius * Math.cos(angle), p.y + radius * Math.sin(angle));

  path.forEach((p, i) => {
    const prev = path[(i + path.length - 1) % path.length];
    const next = path[(i + 1) % path.length];
    const angle = direction(p, next);
    const start = angle + opening;
    const end = angle + Math.PI - opening;
    shape.absarc(p.x, p.y, radius, direction(p, prev) - opening, start, true);
    const a = onCircle(p, start);
    const b = onCircle(next, end);
    const handle = Math.min(radius * .46, a.distanceTo(b) * .44);
    shape.bezierCurveTo(a.x + handle * Math.sin(start), a.y - handle * Math.cos(start),
      b.x - handle * Math.sin(end), b.y + handle * Math.cos(end), b.x, b.y);
  });
  return shape;
}

const radius = 36;
const growth = 6;
const shapes = events.map(e => contour(e.ids, radius));

const outlines = shapes.map(shape => shape.getPoints(32).map(p => p.x + ',' + p.y).join(' '));

export default function MemoryExplorer() {
  const [active, select] = useState<number | null>(null);
  const [anchor, setAnchor] = useState({ x: .5, y: .5 });
  const map = useRef<HTMLDivElement>(null);
  function followPointer(pointer: React.MouseEvent) {
    const bounds = map.current!.getBoundingClientRect();
    setAnchor({
      x: (pointer.clientX - bounds.left) / bounds.width,
      y: (pointer.clientY - bounds.top) / bounds.height,
    });
  }
  function showEdge(index: number, pointer?: React.MouseEvent<SVGPolygonElement>) {
    if (pointer) {
      followPointer(pointer);
    } else {
      const ids = events[index].ids;
      const center = ids.reduce((sum, id) => sum.add(positions[id]), new Vector2()).divideScalar(ids.length);
      setAnchor({ x: center.x / width, y: center.y / height });
    }
    inspect(null);
    select(index);
  }
  const [node, inspect] = useState<number | null>(null);
  function showNode(index: number, pointer?: React.MouseEvent) {
    if (pointer) followPointer(pointer);
    else setAnchor({ x: positions[index].x / width, y: positions[index].y / height });
    select(current => current !== null && events[current].ids.includes(index)
      ? current : events.findIndex(item => item.ids.includes(index)));
    inspect(index);
  }
  function leaveTarget(e: React.PointerEvent | React.FocusEvent) {
    if (e.relatedTarget instanceof Element && e.relatedTarget.closest('.entity-target, .memory-map polygon')) return;
    inspect(null);
    select(null);
  }
  useEffect(() => {
    if (node === null && active === null) return;
    function dismiss(e: PointerEvent) {
      if (!(e.target instanceof Element && e.target.closest('.memory-map polygon, .memory-info, .entity-target'))) select(null);
      if (!(e.target instanceof Element && e.target.closest('.entity-target'))) inspect(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') { inspect(null); select(null); }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [node, active]);
  const event = active === null ? null : events[active];
  const canvas = useRef<HTMLCanvasElement>(null);
  const render = useRef<(index: number) => void>(() => {});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = canvas.current!;
    const gl = el.getContext('webgl2', { alpha: true, antialias: true });
    if (!gl) return;
    let disposed = false;
    let cleanup = () => {};
    import('three').then(THREE => {
      if (disposed) return;
      const renderer = new THREE.WebGLRenderer({ canvas: el, context: gl, alpha: true, antialias: true });
      const camera = new THREE.OrthographicCamera(0, width, 0, height, .1, 10);
      camera.position.z = 2;
      const scene = new THREE.Scene();
      const meshes = shapes.map((shape, i) => {
        const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape, 32), new THREE.MeshBasicMaterial({
          color: events[i].color, side: THREE.DoubleSide, transparent: true, depthWrite: false,
        }));
        scene.add(mesh);
        return mesh;
      });
      // Cache half-pixel steps so switching events never moves shared entities.
      const frames = meshes.map(mesh => [mesh.geometry]);
      const levels = meshes.map(() => 0);
      const reduced = matchMedia('(prefers-reduced-motion: reduce)');
      let frame = 0;
      render.current = index => {
        cancelAnimationFrame(frame);
        const initial = levels.slice();
        const start = performance.now();
        function draw(now: number) {
          const t = reduced.matches ? 1 : Math.min(1, Math.max(0, (now - start) / 260));
          meshes.forEach((mesh, i) => {
            const target = i === index ? 1 : 0;
            const level = target + (initial[i] - target) * (1 - t) ** 3;
            levels[i] = level;
            const step = Math.round(level * growth * 2);
            mesh.geometry = frames[i][step] ??= new THREE.ShapeGeometry(
              contour(events[i].ids, radius + step / 2), 32);
            mesh.material.opacity = .16 + .68 * level;
            mesh.renderOrder = target;
          });
          renderer.render(scene, camera);
          if (t < 1) frame = requestAnimationFrame(draw);
        }
        draw(start);
      };
      render.current(-1);
      const observer = new ResizeObserver(() => {
        renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, 1.5), 3));
        renderer.setSize(el.clientWidth, el.clientHeight, false);
        renderer.render(scene, camera);
        setReady(true);
      });
      observer.observe(el);
      cleanup = () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        frames.forEach(steps => steps.forEach(geometry => geometry.dispose()));
        meshes.forEach(mesh => mesh.material.dispose());
        renderer.dispose();
      };
    });
    return () => { disposed = true; cleanup(); };
  }, []);
  useEffect(() => { render.current(active ?? -1); }, [active, ready]);

  return <div className="memory-demo">
    <div className="memory-map" ref={map} style={{ aspectRatio: width / height }}>
      <canvas ref={canvas} aria-hidden="true" style={{ opacity: ready ? 1 : 0 }} />
      <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Explore a hyperedge">
        {shapes.map((shape, i) => <polygon key={i}
          points={outlines[i]}
          fill={events[i].color} opacity={ready ? 0 : i === active ? .84 : .16}
          stroke={events[i].color} strokeLinejoin="round" strokeWidth={i === active ? growth * 2 : 0}
          role="button" tabIndex={0} aria-label={events[i].title}
          aria-describedby={active === i ? 'edge-details' : undefined}
          onPointerEnter={e => { if (e.pointerType === 'mouse') showEdge(i, e); }}
          onPointerMove={e => { if (e.pointerType === 'mouse' && active === i) followPointer(e); }}
          onPointerLeave={e => { if (e.pointerType === 'mouse') leaveTarget(e); }}
          onFocus={e => { if (e.currentTarget.matches(':focus-visible')) showEdge(i); }}
          onBlur={leaveTarget}
          onClick={e => showEdge(i, e.detail ? e : undefined)}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showEdge(i); }
          }} />)}
        {nodes.map(([name,x,y], i) => <g key={name}>
          {event?.ids.includes(i) && <circle cx={x} cy={y} r="14" fill="#ffffff55" stroke="#ffffffbb" />}
          <circle cx={x} cy={y} r={event?.ids.includes(i) ? 8 : 5} fill="var(--bg)" stroke="white" strokeWidth="2"/>
        </g>)}
      </svg>
      {nodes.map(([name, x, y], i) => <button key={name} type="button" className="entity-target"
        style={{ left: 100 * x / width + '%', top: 100 * y / height + '%' }}
        aria-label={name + ' properties'} aria-describedby={node === i ? 'edge-details' : undefined}
        onPointerEnter={e => { if (e.pointerType === 'mouse') showNode(i, e); }}
        onPointerMove={e => { if (e.pointerType === 'mouse' && node === i) followPointer(e); }}
        onPointerLeave={e => { if (e.pointerType === 'mouse') leaveTarget(e); }}
        onFocus={e => { if (e.currentTarget.matches(':focus-visible')) showNode(i); }}
        onBlur={leaveTarget} onClick={e => showNode(i, e.detail ? e : undefined)} />)}
      {event?.ids.map(i => {
        const [name, x, y] = nodes[i];
        return <span aria-hidden="true" key={name} className={y < 110 * verticalScale || i === 11 ? "entity-label above" : "entity-label"}
          style={{ left: 100 * x / width + '%', top: 100 * y / height + '%' }}>{name}</span>;
      })}
      {event && <div id="edge-details" role="tooltip"
        className="memory-info" data-side={anchor.x <= .5 ? "right" : "left"}
        style={{
          '--edge-offset': (anchor.x <= .5 ? anchor.x : 1 - anchor.x) * 100 + '%',
          '--edge-x': anchor.x * 100 + '%',
          '--edge-y': anchor.y * 100 + '%',
          '--edge-shift': -anchor.y * 100 + '%',
        } as React.CSSProperties}>
        <strong className="memory-tag"><i style={{ background: event.color }} />{event.title}</strong>
        <p>{event.text}</p>
        <div className="memory-source">
          <small>Example source</small>
          <strong>{event.source}</strong>
        </div>
        <small>{event.ids.length} entities</small>
        <ul>{event.ids.map(i => <li key={i} className={node === i ? "inspected" : undefined}>{nodes[i][0]}</li>)}</ul>
        {node !== null && <EntityProperties index={node} />}
      </div>}
    </div>
  </div>;
}

