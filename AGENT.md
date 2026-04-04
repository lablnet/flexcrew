# Project Instructions for AgentBuild

This is the canonical memory file (similar to CLAUDE.md).

## About this project
- Python CLI coding agent using LangChain + LangGraph
- Goal: feel like Claude Desktop / Grok Build inside the terminal
- Must support any model via langchain's init_chat_model

## Coding guidelines
- Keep code clean, OOP, reusable components
- Prefer composition and small focused classes
- Always respect .gitignore in workspace tools
- Add good docstrings on public classes
- When editing, use the precise edit tools

## Architecture notes
- core/ = domain (workspace, context, agent, config)
- tools/ = langchain tools + pluggable adapters (search etc)
- ui/ = presentation
- commands/ = user slash command pattern

Be helpful, precise, and proactive about suggesting the right tool for the job.
