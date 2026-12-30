# Quodix MCP

**English** | [Español](README.es.md)

Verifiable evidence for AI agents, from your own documents.

> **Status:** early development. It indexes and searches documents, and verifies quotes, from the command line. Agents cannot use it yet, and it is not published on npm.

Quodix will be an [MCP](https://modelcontextprotocol.io) server that runs on your computer. It will let agents such as Claude Code, Codex, Pi Agent or gentle-shell search a project's contracts, manuals and specifications, and check that every verbatim quote exists in the document.

## What it will do

- Search PDF, DOCX, Markdown and TXT files by meaning and by exact text.
- Return citations with the file, location and verbatim text.
- Verify quotes without using AI.
- Keep a local query history.
- Keep each project's documents separate.

## Try it from source

Requires Node.js 22 or later.

```bash
git clone https://github.com/carlose119/Quodix-MCP.git
cd Quodix-MCP
npm ci
npm run build
npm link
```

Then, from your project's folder:

```bash
quodix init --dir ./docs   # creates quodix.config.json; repeat --dir for more folders
quodix sync                # indexes new, changed and deleted documents
quodix search "notice period"
quodix verify "thirty (30) days"   # checks a quote word for word, without AI
```

- The first `sync` downloads two models (about 725 MB) from Hugging Face. Your documents are never sent.
- `quodix search` shows the passages with their file, page, section or line. Narrow it with `--folder` and `--type`.
- Each search estimates its evidence as `strong`, `weak` or `none`. It can be wrong: check the passages.
- The estimate adds one to three seconds per search. Set `rerank` to `false` to turn it off and skip its 590 MB model.
- `quodix verify` tolerates only spaces, line breaks, word breaks and quotation mark styles. A different number, word, sign or capital letter is reported as not found.
- A verified quote exists in the document, but it can still be misleading out of context: "shall be renewed" is also part of "under no circumstances shall be renewed". Read the passage shown.
- `quodix sync` lists the files it cannot read, such as scans, damaged files and password-protected files.
- To exclude files, create `.quodixignore` in the project folder. It uses the `.gitignore` syntax.
- Folders must be inside the project. Symbolic links are skipped.
- The index contains the text of your documents, unencrypted. It is stored in your user data folder, outside the project.

Optional settings in `quodix.config.json`:

```json
{
  "project_name": "my-project",
  "knowledge_dirs": ["./docs"],
  "retrieval": { "top_k": 6, "max_tokens_per_response": 3000, "rerank": true }
}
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
| 1 | MVP | In progress |
| 2 | Daily use | Pending |
| 3 | Complex documents | Pending |

## Documentation

- [PRD.md](PRD.md): requirements, architecture and roadmap (in Spanish).
- [docs/phase-0-results.md](docs/phase-0-results.md): comparison with alternatives (in Spanish).
- [eval/README.md](eval/README.md): fictional documents and questions used to measure quality (in Spanish).
- [AGENTS.md](AGENTS.md): instructions for AI agents working in this repository.

## License

[Apache-2.0](LICENSE)
