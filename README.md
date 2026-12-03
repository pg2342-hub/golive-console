# golive console

Live app: https://pranavgudise.dev/golive-console/

A release console for AI agents that are already in production. Before a change ships (a cheaper model, a shorter prompt), it replays real logged conversations against the tool results recorded when they happened, runs the version in production and the candidate side by side, and decides **ship, hold or block**.

- **Releases:** every candidate against production, with its decision, worst run, critical failures, regressions, cost and latency.
- **Release detail:** why it ships or is blocked, the conversations it broke and what the candidate actually did, the risky conversations run by run, and which release rules held.
- **Conversation compare:** one conversation, production and candidate side by side for each run: tool calls (recorded, or off script), replies, cost, latency and every check. Mark it acceptable or a real problem.
- **Gate rules:** change a rule (protect a group, the regression allowance, the cost cap) and every stored result is regraded at once, on every screen. No model calls.
- Light and dark, and usable on a phone.

## The data

The demo runs on the [support agent example](https://github.com/pg2342-hub/golive-gate/tree/main/examples/support_agent) from [golive-gate](https://github.com/pg2342-hub/golive-gate): 100 conversations sampled from 400 logged ones (made up: a fictional store, example.com customers), and four Claude agents recorded once through the API, 3 runs each. In production: Claude Sonnet 5.5. Candidates: Claude Haiku 5.5 with a shorter prompt, then two fixes. The decisions match `golive release`: block, block, ship.

`scripts/build_data.py` replays those recordings with golive-gate and writes `public/data.json`; the release rules in `src/release.ts` mirror golive-gate's `release.compare` so the browser can regrade live. `src/release.test.ts` checks both agree on the recorded data.

## Run it

```
npm install
npm run dev        # http://localhost:5173/golive-console/
npm test
npm run build      # dist/
```

Rebuild the data (needs golive-gate installed): `python scripts/build_data.py path/to/golive-gate/examples/support_agent`.

Built with React, TypeScript and Vite. IBM Plex Sans and IBM Plex Mono. Reviews, draft rules and the theme are kept in your browser only.

## License

MIT
