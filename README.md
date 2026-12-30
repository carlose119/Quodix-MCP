# Quodix MCP

**English** | [Español](README.es.md)

Verifiable evidence for AI agents, from your own documents.

> **Status:** in definition. There is no installable version yet.

Quodix will be an [MCP](https://modelcontextprotocol.io) server that runs on your computer. It will let agents such as Claude Code, Codex, Pi Agent or gentle-shell search a project's contracts, manuals and specifications, and check that every verbatim quote exists in the document.

## What it will do

- Search PDF, DOCX, Markdown and TXT files by meaning and by exact text.
- Return citations with the file, location and verbatim text.
- Verify quotes without using AI.
- Keep a local query history.
- Keep each project's documents separate.

## Planned agents

- **Automatic linking in the MVP:** Claude Code, Codex, Pi Agent, gentle-shell and Claude Desktop.
- **Manual setup guide in the MVP:** OpenCode, Gemini CLI, Cursor and GitHub Copilot in VS Code.
- **Others:** any MCP client that supports `stdio`, with a generic configuration.

## Privacy

Quodix will not send your documents to any service. The passages your agent receives may still reach the provider of the model that agent uses.

## Project status

| Phase | Content | Status |
|---|---|---|
| 0 | Validation and comparison with alternatives | In progress: evaluation set ready |
| 1 | MVP | Pending |
| 2 | Daily use | Pending |
| 3 | Complex documents | Pending |

## Documentation

These documents are in Spanish:

- [PRD.md](PRD.md): requirements, architecture and roadmap.
- [eval/README.md](eval/README.md): fictional documents and questions used to measure quality.
- [AGENTS.md](AGENTS.md): instructions for AI agents working in this repository.

## License

[Apache-2.0](LICENSE)
