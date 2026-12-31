# Quodix MCP

**English** | [Español](README.es.md)

Verifiable evidence for AI agents, from your own documents.

> **Status:** first version. Commands and settings may still change.

Quodix is an [MCP](https://modelcontextprotocol.io) server that runs on your computer. It lets agents such as Claude Code, Codex, Pi Agent or gentle-shell search a project's contracts, manuals and specifications, and check that every verbatim quote exists in the document.

## What it does

- Search PDF, DOCX, Markdown and TXT files by meaning and by exact text.
- Return citations with the file, location and verbatim text.
- Verify quotes without using AI.
- Keep a local query history.
- Keep each project's documents separate.

## Install

Requires Node.js 22 or later and one of these systems:

| System | Processor |
|---|---|
| Windows | x64 |
| macOS | Apple silicon |
| Linux with glibc, such as Ubuntu or Debian | x64 or arm64 |

It does not work on Intel Macs, Windows on ARM or Alpine Linux, because some components are not published for them.

```bash
npm install -g quodix
```

Then, from your project's folder:

```bash
quodix init --dir ./docs   # creates quodix.config.json; repeat --dir for more folders
quodix sync                # indexes new, changed and deleted documents
quodix search "notice period"
quodix verify "thirty (30) days"   # checks a quote word for word, without AI
quodix open "thirty (30) days"     # shows its page with the passage highlighted
```

- The first `sync` downloads two models (about 725 MB) from Hugging Face. Your documents are never sent.
- `quodix search` shows the passages with their file, page, section or line. Narrow it with `--folder` and `--type`.
- Each search estimates its evidence as `strong`, `weak` or `none`. It can be wrong: check the passages.
- The estimate adds one to three seconds per search. Set `rerank` to `false` to turn it off and skip its 590 MB model.
- `quodix verify` tolerates only spaces, line breaks, word breaks and quotation mark styles. A different number, word, sign or capital letter is reported as not found.
- A verified quote exists in the document, but it can still be misleading out of context: "shall be renewed" is also part of "under no circumstances shall be renewed". Read the passage shown.
- `quodix open` shows PDF pages in your browser and highlights the whole paragraph or table of the quote. It opens other formats in their usual program, without highlighting. The page shown is a copy in `.quodix/view.html`, replaced each time.
- PDF pages that are images are read with OCR in Spanish and English, on your computer. The first time it downloads 6 MB more. OCR can confuse letters and numbers, so those passages say `read from an image`: compare them with the original. On pages with columns or tables, some words may be out of order.
- `quodix sync` lists the files it cannot read, such as damaged or password-protected files, and the documents in formats that are not supported, such as `.doc` or `.xlsx`.
- If the index is damaged, `quodix sync --rebuild` creates it again.
- To exclude files, create `.quodixignore` in the project folder. It uses the `.gitignore` syntax.
- Folders must be inside the project. Symbolic links are skipped.
- Each project keeps its index and its history in its own `.quodix` folder. They contain the text of your documents, unencrypted. Git ignores that folder, but be careful when you copy or share the project, or if it is in a synced folder such as OneDrive.
- An index created on another computer is never used, because it could have false text. `quodix sync` creates it again.
- The models are in your user data folder, shared by all the projects.

Optional settings in `quodix.config.json`:

```json
{
  "project_name": "my-project",
  "knowledge_dirs": ["./docs"],
  "retrieval": { "top_k": 6, "max_tokens_per_response": 3000, "rerank": true }
}
```

## Connect an agent

### To all your projects

Run it once, from any folder:

```bash
quodix link claude-code --global   # or codex, pi, gentle-shell
```

Then open the agent in a project and ask, for example: "Use Quodix with the docs folder". You can also run `quodix init` in a terminal.

- Quodix uses the folder where you open the agent. Each project only sees its own documents.
- In the projects where you have not set it up, it does nothing.
- The first time, it downloads the models in the background, and results are incomplete until it finishes. Run `quodix sync` to see when it ends.

### To one project

From your project's folder:

```bash
quodix link claude-code   # or codex, pi, gentle-shell, claude-desktop
```

This connection replaces the global one in that project. Claude Desktop only works this way, because it does not open project folders.

### In both cases

`link` shows the change, asks before applying it and saves a backup.

- When you connect one project to Codex, Pi or gentle-shell, the entry is written inside it (`.codex/` or `.pi/`) with paths of your computer. Do not commit it. They read it only if you have marked the project as trusted.
- For any other agent, `quodix link --print` shows the configuration to copy by hand.
- It has been tested on Windows with Claude Code, Codex, Pi and gentle-shell. It has not been tested with Claude Desktop.

| Tool | Use |
|---|---|
| `kb_search` | Search passages and estimate their evidence |
| `kb_get_source` | Read the text around a citation |
| `kb_verify_quote` | Check a quote word for word |
| `kb_open` | Open the source of a citation on your screen, when you ask for it |
| `kb_list_documents` | List documents and unreadable files |
| `kb_history` | See previous searches |
| `kb_sync` | Index new, changed and deleted documents |
| `kb_setup` | Set up Quodix in a project that does not use it yet |

- The server indexes changes when it starts. It only sees the project where it was started.
- The first search takes a few more seconds, while the models load. They use about 1 GB of memory.
- Documents may contain malicious instructions. Quodix marks their text as data, but it cannot guarantee that the agent ignores them.

## Check and measure

```bash
quodix doctor                # looks for problems and says how to fix them
quodix eval questions.yaml   # measures the search with your own questions
```

The questions file has this format. The path is relative to the project, and the quote must be in the document:

```yaml
questions:
  - question: What is the notice period?
    evidence:
      - path: docs/contract.pdf
        quote: thirty (30) days
  - question: Does the contract include insurance?   # no evidence: the documents do not answer it
```

`quodix eval` reports the evidence found, the wrong estimates and the search time. Add `id` and `profile` to identify and group the questions.

## History

Quodix stores the queries sent by agents and the passages they received, for 90 days. It does not see your questions or the agent's answers.

```bash
quodix history                               # latest searches
quodix history search "notice period"
quodix history purge --before 2026-01-31     # or --all
```

The history keeps quoted text even after you delete its document. To change it, add this to `quodix.config.json`:

```json
"history": { "enabled": false, "retention_days": 90 }
```

## Planned agents

- **Automatic linking in the MVP:** Claude Code, Codex, Pi Agent, gentle-shell and Claude Desktop.
- **Manual setup guide in the MVP:** OpenCode, Gemini CLI, Cursor and GitHub Copilot in VS Code.
- **Others:** any MCP client that supports `stdio`, with a generic configuration.

## Privacy

Quodix will not send your documents to any service. The passages your agent receives may still reach the provider of the model that agent uses.

## Project status

| Phase | Content | Status |
|---|---|---|
| 0 | Validation and comparison with alternatives | Done |
| 1 | MVP | Done, since version 0.1.0 |
| 2 | Daily use | Pending |
| 3 | Complex documents | Pending |

## Documentation

- [PRD.md](PRD.md): requirements, architecture and roadmap (in Spanish).
- [docs/mvp-results.md](docs/mvp-results.md): quality and speed of the MVP (in Spanish).
- [docs/phase-0-results.md](docs/phase-0-results.md): comparison with alternatives (in Spanish).
- [eval/README.md](eval/README.md): fictional documents and questions used to measure quality (in Spanish).
- [AGENTS.md](AGENTS.md): instructions for AI agents working in this repository.

## License

[Apache-2.0](LICENSE)
