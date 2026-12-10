#!/usr/bin/env node
// Records one scene as a seamless looping video.
//
//   npm --prefix demo run record -- <scene> [--duration <ms>] [--url http://127.0.0.1:5180]
//
// Needs the demo's dev server (npm --prefix demo run dev, port 5180), the locally installed Google Chrome, and
// ffmpeg on PATH (or FFMPEG=/path/to/ffmpeg).
//
// How it works:
// 1. Opens <url>/?scene=<scene>&capture=1 in Chrome at 1280 x 800, device scale 2, with the kit's virtual clock
//    (kit/clock.ts, installVirtualClock) installed before any page script runs. Time then moves only when this
//    script steps it, exactly one 60 fps frame at a time, so every render of a frame is identical.
// 2. The loop length and the poster time come from the scene module (LOOP_MS, POSTER_MS), which the page puts on
//    window.__scene. The scene's script marks its first line with act.mark('start'); this script steps until the
//    second loop starts (the first loop learns the cursor's timing, so the second and later loops are identical),
//    then saves exactly LOOP_MS of frames as PNG under demo/out/frames-<scene>/, and checks that the next loop
//    starts on the very next frame: the last frame leads into the first.
// 3. ffmpeg writes docs/videos/<scene>.mp4 (H.264, yuv420p, +faststart, CRF 18), <scene>.webm (VP9) and
//    <scene>-poster.png (the frame at POSTER_MS), all 1280 x 800, scaled down from the 2x frames.

import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const demo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repo = resolve(demo, '..')
const FPS = 60

function parse(argv) {
  const args = { scene: null, duration: null, url: 'http://127.0.0.1:5180' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--duration') args.duration = Number(argv[++i])
    else if (a === '--url') args.url = argv[++i]
    else if (a === '--help' || a === '-h') args.help = true
    else if (!args.scene) args.scene = a
    else throw new Error(`Unexpected argument: ${a}`)
  }
  return args
}

const args = parse(process.argv.slice(2))
if (args.help || !args.scene) {
  console.log('Usage: npm --prefix demo run record -- <scene> [--duration <ms>] [--url http://127.0.0.1:5180]')
  process.exit(args.help ? 0 : 2)
}
if (args.duration !== null && !(args.duration > 0)) throw new Error('--duration takes a positive number of ms')

const ffmpeg = process.env.FFMPEG ?? (existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg')

// The clock goes in as one self-contained script, bundled from the kit's own source.
async function clockScript() {
  const { build } = await import('esbuild')
  const out = await build({
    stdin: {
      contents: `import { installVirtualClock } from './kit/clock.ts'; installVirtualClock({ fps: ${FPS}, epoch: Date.UTC(2026, 10, 26, 9, 44) })`,
      resolveDir: demo,
      loader: 'ts',
    },
    bundle: true,
    format: 'iife',
    target: 'chrome120',
    write: false,
  })
  return out.outputFiles[0].text
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })
  const problems = []
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
  await page.addInitScript({ content: await clockScript() })
  const url = `${args.url}/?scene=${encodeURIComponent(args.scene)}&capture=1`
  await page.goto(url, { waitUntil: 'load' })

  // The page loads its scene and fonts on native promises; wait for it from out here (in-page timers are virtual).
  let scene = null
  for (let i = 0; i < 200 && !scene; i++) {
    scene = await page.evaluate(() => (window.__stageshow?.clock && document.querySelector('.ss-stage') ? window.__scene ?? null : null))
    if (!scene) await sleep(50)
  }
  if (!scene) throw new Error(`The scene "${args.scene}" did not load at ${url}. Is the dev server running?\n${problems.join('\n')}`)

  const loopMs = scene.loopMs
  const durationMs = args.duration ?? loopMs
  const frames = Math.round((durationMs * FPS) / 1000)
  const posterIndex = Math.round((scene.posterMs * FPS) / 1000)
  console.log(`${args.scene}: loop ${loopMs} ms, recording ${durationMs} ms = ${frames} frames at ${FPS} fps; poster at ${scene.posterMs} ms`)

  const step = () => page.evaluate(() => window.__stageshow.clock.step(1))
  const mark = () => page.evaluate(() => document.querySelector('.ss-stage')?.getAttribute('data-mark') ?? '')

  // Step to the start of the second loop: the second time the mark turns to "start".
  let starts = 0
  let last = await mark()
  if (last === 'start') starts = 1
  const limit = Math.ceil(((loopMs * 2 + 5000) * FPS) / 1000)
  for (let i = 0; starts < 2; i++) {
    if (i > limit) throw new Error('No loop start found: the scene script must call act.mark("start") on its first line.')
    await step()
    const now = await mark()
    if (now === 'start' && last !== 'start') starts++
    last = now
  }

  const dir = join(demo, 'out', `frames-${args.scene}`)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const name = (i) => join(dir, `f${String(i).padStart(5, '0')}.png`)
  const clip = { x: 0, y: 0, width: scene.width, height: scene.height }
  for (let i = 0; i < frames; i++) {
    if (i > 0) await step()
    await page.screenshot({ path: name(i), clip, animations: 'allow', caret: 'initial' })
    if (i % 60 === 0) process.stdout.write(`\r  frame ${i + 1}/${frames}`)
  }
  process.stdout.write(`\r  frame ${frames}/${frames}\n`)

  // The seam: one step past the last saved frame must be the next loop's first frame.
  if (scene.endsWithCut) console.log('  seam: the scene ends with a cut; the next loop resets before its first frame')
  else if (args.duration === null) {
    await step()
    const next = await mark()
    if (next !== 'start') problems.push(`seam: the frame after the last one is not a loop start (mark "${next}")`)
    else console.log('  seam: the frame after the last saved frame starts the next loop')
  }
  await browser.close()

  // ---- Encode ----
  const videos = join(repo, 'docs', 'videos')
  mkdirSync(videos, { recursive: true })
  const input = join(dir, 'f%05d.png')
  const scale = `scale=${scene.width}:${scene.height}:flags=lanczos`
  const run = (label, argv) => {
    const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...argv], { stdio: 'inherit' })
    if (r.status !== 0) throw new Error(`ffmpeg failed: ${label}`)
    console.log(`  wrote ${label}`)
  }
  const mp4 = join(videos, `${args.scene}.mp4`)
  const webm = join(videos, `${args.scene}.webm`)
  const poster = join(videos, `${args.scene}-poster.png`)
  run(mp4, ['-framerate', String(FPS), '-i', input, '-vf', `${scale},format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', String(FPS), mp4])
  run(webm, ['-framerate', String(FPS), '-i', input, '-vf', `${scale},format=yuv420p`, '-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-pix_fmt', 'yuv420p', '-r', String(FPS), webm])
  const posterFrame = name(Math.min(posterIndex, frames - 1))
  run(poster, ['-i', posterFrame, '-vf', scale, '-frames:v', '1', poster])
  copyFileSync(posterFrame, join(dir, 'poster-2x.png'))

  console.log(`  frames kept in ${dir} (${readdirSync(dir).length} files; demo/out is not committed)`)
  if (problems.length) {
    console.log('Page warnings and errors:\n  ' + problems.join('\n  '))
    process.exitCode = problems.some((p) => p.startsWith('seam') || p.startsWith('pageerror')) ? 1 : 0
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
