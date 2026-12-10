import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { scenes } from './scenes'
import { STAGE } from './shared/stage'
import './main.css'

// One page for every scene.
//   ?scene=banner              the scene with a small viewer: scene links and Replay
//   ?scene=banner&capture=1    the scene alone at 1280 x 800, no viewer chrome (filming and recording)
// The recorder (scripts/record.mjs) installs the kit's virtual clock before this file runs and reads
// window.__scene for the loop length and the poster time.

declare global {
  interface Window {
    __scene?: { name: string; loopMs: number; posterMs: number; endsWithCut: boolean; width: number; height: number }
  }
}

const params = new URLSearchParams(location.search)
const name = params.get('scene') ?? 'banner'
const capture = params.get('capture') === '1'

function Viewer({ Scene }: { Scene: React.ComponentType }) {
  const [run, setRun] = useState(0)
  return (
    <div className="viewer">
      <nav className="viewer__bar" aria-label="Scenes">
        {Object.keys(scenes).map((key) => (
          <a key={key} href={`?scene=${key}`} aria-current={key === name ? 'page' : undefined}>
            {key}
          </a>
        ))}
        <button type="button" onClick={() => setRun((n) => n + 1)}>
          Replay
        </button>
        <a href={`?scene=${name}&capture=1`}>Capture view</a>
      </nav>
      <div className="viewer__frame">
        <Scene key={run} />
      </div>
    </div>
  )
}

async function boot() {
  const root = document.getElementById('root')!
  const load = scenes[name]
  if (!load) {
    root.textContent = `Unknown scene "${name}". Scenes: ${Object.keys(scenes).join(', ')}.`
    return
  }
  const module = await load()
  // The extension's font is inlined; wait for it so every measured label is measured in it
  await Promise.all(['400', '500', '600'].map((w) => document.fonts.load(`${w} 13px Outfit`)))
  await document.fonts.ready
  window.__scene = { name, loopMs: module.LOOP_MS, posterMs: module.POSTER_MS, endsWithCut: module.ENDS_WITH_CUT === true, ...STAGE }
  const Scene = module.default
  document.documentElement.dataset.capture = String(capture)
  createRoot(root).render(
    <StrictMode>
      {capture ? (
        <div id="capture" style={{ width: STAGE.width, height: STAGE.height }}>
          <Scene />
        </div>
      ) : (
        <Viewer Scene={Scene} />
      )}
    </StrictMode>,
  )
}

boot()
