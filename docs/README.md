# Documentation Index

Welcome to the `agentbuild` core architecture documentation. Here is an index of the architectural guides:

1. **[System Architecture](architecture.md)**
   * Overview of the monorepo package structure.
   * Visual relationship diagram between `core`, `client`, `cli`, `tui`, and `desktop` packages.
   * Technical stack overview.

2. **[Agent Lifecycle & Execution Flow](agent_lifecycle.md)**
   * Sequenced flow diagram of startup, prompt construction, memory restoration, and the `invokeAgent` execution cycle.
   * Overview of checkpoint saver state restoration.

3. **[Tool Execution & Hook System](tool_execution.md)**
   * Details on how tools are configured and dynamically wrapped.
   * Sequenced diagram of pre/post hook execution, file snapshots, and callback notification routing to frontends.
