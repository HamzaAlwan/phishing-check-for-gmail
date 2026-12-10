# Recorded AI answers

Each JSON file here holds the answers one AI model gave to the synthetic test corpus (`tests/fixtures/corpus.js`), so the tests can check the prompt's answer format and the parser with no network and no cost. The corpus is made up; no real mail is in these files.

A file keeps, for each corpus message and payload variant, a hash of the payload that was sent, the HTTP status and a trimmed copy of the answer (model name, finish reason, the answer text, and an error's code and type). It never holds a request header, a credential, a run id or a generation id.

Record (billed to the provider account; the key is read from the environment):

```sh
npm run eval:ai -- --provider openrouter --model gpt-6-luna --record --variants D
```

This writes `tests/fixtures/ai-recordings/<provider>-<model>.json` and a report in `reports/`.

Replay (free, no key, no network):

```sh
npm run eval:ai -- --replay tests/fixtures/ai-recordings/openrouter-gpt-6-luna.json
```

`npm test` replays every file here (`tests/ai-replay.test.js`). The replay report gives the recording date and age, says whether the prompt has changed since, and counts stale entries (the payload changed), missing entries (the message left the corpus) and changed answers (today's parser reads the answer differently).

Re-record when the prompt, the models or the corpus change.

`openrouter-gpt-6-luna.json` was recorded in November 2026 through a relay that has since been removed. The relay returned OpenRouter's answer format unchanged, so the file replays as an OpenRouter recording.
