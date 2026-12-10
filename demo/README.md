# Product videos

This folder makes the short looping videos of Phishing Check for Gmail that the
main README shows. It is its own small Vite and React project, separate from the
extension: it draws a plain mail client and the extension's banner, plays a
short scripted story with a cursor, and films it to `docs/videos/`.

Nothing here is part of the extension. The extension's `src/`, `extension/` and
`tests/` do not use it.

## What is in it

- `scenes/`: one folder per video. `scenes/banner/` is the first one.
- `shared/`: the parts every scene uses. `MailShell.tsx` is an unbranded mail
  client (its chrome says "Mail"), `Banner.tsx` and `gpc.css` are the
  extension's banner and design tokens, and `story.ts` holds the fictional
  message and the texts the real detector returns for it.
- `kit/`: the Stageshow kit, vendored. Stageshow is a React kit for faux product
  UI, MIT licensed. It comes from https://github.com/benjitaylor/skills
  (folder `stageshow`, version 1.1.1). Its `LICENSE` and `NOTICE.md` are kept in `kit/`.
- `scripts/record.mjs`: records a scene as a seamless loop.
- `scripts/stageshow/`: Stageshow's rehearsal tools (`film.mjs` and its
  helpers), MIT licensed like the kit.

## What was removed from the kit

The repository is open source, so `demo/` holds nothing its owner cannot
redistribute. These parts of the upstream kit were removed:

- `kit/brands/`: the bundled logo artwork of other companies (payment cards,
  banks, apps, crypto) with its `SOURCES.md` and license files.
- `BrandMark`, the part that drew that artwork, and its export.
- The skill's `assets/app-icons.ts` (app icons from other products) was never
  copied here.

`kit/NOTICE.md` is the upstream notice and still mentions those parts.

## Preview

```sh
npm --prefix demo ci
npm --prefix demo run dev
```

Then open `http://127.0.0.1:5180/?scene=banner`. Add `&capture=1` to see the
scene alone at its 1280 × 800 size.

## Record

With the dev server running, Google Chrome installed and `ffmpeg` on the path:

```sh
node demo/scripts/record.mjs banner
```

This takes about 80 seconds and writes `docs/videos/banner.mp4`, `banner.webm`
and `banner-poster.png` (1280 × 800, 60 fps). The recorder steps the kit's
virtual clock one frame at a time, so every recording of a scene is identical.

## Rehearse

From `demo/`:

```sh
node scripts/stageshow/film.mjs "http://127.0.0.1:5180/?scene=banner&capture=1" \
  --width 1280 --pad 0 --gate --every 500 --count 24 --out out/shots/banner.png
```

It writes a contact sheet and ends `rehearsal passed` when it finds no faults.
`out/` is not committed.
