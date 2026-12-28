# cross

My portfolio: selected systems I've built or run.

Live: https://0x18231879.github.io/portfolio/

- **e2ee-core** — interactive end-to-end encryption demo, co-built with [0xkrul](https://github.com/0xkrul).
- **netwatch** — passive network monitor; one synthetic frame through the whole pipeline.
- **zf-trading** — watch → divergence → context gate → dispatch, shown as a synthetic candle replay.
- **mimmick** — fleet inventory and private-hosting migrations; a synthetic operator console.
- **sentinel** — self-hosted osint workspace; a synthetic case graph with provenance and proposal review.
- **homelab** — clickable snapshot of the self-hosted graph.

Static HTML, CSS and JavaScript. No build step.

## run locally

```bash
python3 -m http.server 8788
# open http://127.0.0.1:8788/
```

## notes

- The Netwatch, ZF Trading, Mimmick, Sentinel and Homelab panels are presentations with synthetic data. Nothing on the page talks to a live service or exposes a real network.
- The e2ee-core demo is loaded from `e2ee.js` only when its section approaches the viewport.
- Fonts are loaded from Google Fonts.
