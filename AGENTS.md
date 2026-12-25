# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

## Meridian / Live Edition direction

The current selected visual source of truth is `design/selected-option-2.png` (2026-07-25). Build a full-screen dark radio control center with three adaptive zones: a left rail of tactile news cards, a dominant center radar and radio desk, and a right rail of compact GitHub ranking cards. Use near-black graphite surfaces, restrained cobalt, safety orange, and mint signal accents. The composition should feel like a bespoke late-night broadcast console, not a generic SaaS dashboard, glass UI, or AI template.

The center must include a large radar sweep, legible signal blips, a real image mascot at the lower edge, and a functional hip-hop radio console. The mascot head/eyes should visibly follow the pointer. The radio must play and pause source-authorized preview audio and show real songs scraped from a current public chart with source provenance. Never invent tracks or fallback ranking data.

Use the public interaction language of `https://www.chungsunglau.co.uk/` only for spatial background behavior: subtle grid/particle depth and pointer-driven parallax. Do not copy its branding, portfolio objects, imagery, or text.

The selected cursor is `Quantum Shard` (2026-08-13): a compact, moderately slender, static three-plane AI computation crystal with a ceramic-white face and black face. Its core uses the Meridian logo's sampled primary purple (`#8470FF`) by default and the site's built-in mint (`#7DFFD9`) only inside the left and right scrolling lists. Implement it through the browser's native CSS cursor URL with a system fallback. Do not reintroduce cursor-follow DOM, Canvas cursor drawing, trails, glow, blur, radar rings, or per-frame cursor animation.

Preserve the existing page when extending it with global market coverage. Prioritize mainland Chinese A-share indices, US stock indices, and US equity index futures for premarket reference. Keep futures distinct from cash indices and show source, quote times and possible delays. Never fabricate missing prices or chart data. Track intraday prices automatically and offer 30 trading days, 1 year, 5 years and 10 years. Below each chart, show ten leading constituent companies and their daily price moves. Include Sina Finance and make source differences and delays visible.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.

<!-- code-review-graph MCP tools -->
## MCP Tools: code-review-graph

**IMPORTANT: This project has a knowledge graph. ALWAYS use the
code-review-graph MCP tools BEFORE using Grep/Glob/Read to explore
the codebase.** The graph is faster, cheaper (fewer tokens), and gives
you structural context (callers, dependents, test coverage) that file
scanning cannot.

### When to use graph tools FIRST

- **Exploring code**: `semantic_search_nodes_tool` or `query_graph_tool` instead of Grep
- **Understanding impact**: `get_impact_radius_tool` instead of manually tracing imports
- **Code review**: `detect_changes_tool` + `get_review_context_tool` instead of reading entire files
- **Finding relationships**: `query_graph_tool` with callers_of/callees_of/imports_of/tests_for
- **Architecture questions**: `get_architecture_overview_tool` + `list_communities_tool`

Fall back to Grep/Glob/Read **only** when the graph doesn't cover what you need.

### Key Tools

| Tool | Use when |
| ------ | ---------- |
| `detect_changes_tool` | Reviewing code changes — gives risk-scored analysis |
| `get_review_context_tool` | Need source snippets for review — token-efficient |
| `get_impact_radius_tool` | Understanding blast radius of a change |
| `get_affected_flows_tool` | Finding which execution paths are impacted |
| `query_graph_tool` | Tracing callers, callees, imports, tests, dependencies |
| `semantic_search_nodes_tool` | Finding functions/classes by name or keyword |
| `get_architecture_overview_tool` | Understanding high-level codebase structure |
| `refactor_tool` | Planning renames, finding dead code |

### Workflow

1. The graph auto-updates on file changes (via hooks).
2. Use `detect_changes_tool` for code review.
3. Use `get_affected_flows_tool` to understand impact.
4. Use `query_graph_tool` pattern="tests_for" to check coverage.
