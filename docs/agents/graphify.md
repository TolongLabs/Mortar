# Graphify

Graphify is optional. When `graphify-out/graph.json` exists on your machine, it is a knowledge graph of this repository's code: god nodes, community structure, and cross-file relationships. Documents stay out of it (`.graphifyignore`), so building it needs no model and no API key.

Rules:

- For codebase questions, first run `graphify query "<question>"`, `graphify explain "<concept>"`, `graphify path "<A>" "<B>"`, `graphify affected "<symbol>"`, or `graphify god-nodes`. For example: `graphify query "how does Today choose each card's next step"`, `graphify explain "nextStepFor"`, `graphify path "AskPanel" "createAssistant"`, `graphify affected "PERSONA_PAGES"`. These return a scoped subgraph, usually much smaller than `GRAPH_REPORT.md` or raw grep output.
- Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review or when query, path and explain do not surface enough context. Fall back to grep only when the graph does not answer, or when you need exact text or line numbers.
- `graphify-out/` is gitignored and never committed. Build it once after cloning with `bun run graph` (`graphify update .`), and run it again after you pull or change code. It takes seconds and needs no model.
- Everyone runs the same version, `uv tool install "graphifyy[sql]==0.9.71"` (or `pipx install "graphifyy[sql]==0.9.71"`), because a different one extracts the same code differently and the graph churns. The `sql` extra reads `server/db/schema.sql`; without it those nodes vanish.
- `.graphifyignore` keeps out files with no extractable knowledge: documents, images, video and audio, PDFs and Office files, fonts, archives and binaries, Python bytecode, `server/fixtures/jev-cache.json`, lockfiles, vendored agent tooling and `graphify-out/` itself.
