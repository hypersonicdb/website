import { useState } from 'react';
import { MemoryGraph as HomeGraph } from './memory-graph';
import { MemoryGraph as DeveloperGraph } from './developer-graph';

export default function HeroMemory({ developers = false }) {
  const MemoryGraph = developers ? DeveloperGraph : HomeGraph;
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return <>
    <div className="scene" aria-hidden="true">
      <MemoryGraph src={developers ? "/developer-graph/objects.json" : undefined} style={{ height: '100%' }} background="#170d1d"
        paused={paused} onError={() => setFailed(true)} />
    </div>
    <button className="pause" onClick={() => setPaused(!paused)}
      onPointerEnter={event => { if (event.pointerType === "mouse") setPaused(value => !value); }}
      aria-label={paused ? 'Play animation' : 'Pause animation'}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d={paused ? 'M4 2L14 8L4 14Z' : 'M3 2h3v12H3zM10 2h3v12h-3z'} />
      </svg>
    </button>
  </>;
}
