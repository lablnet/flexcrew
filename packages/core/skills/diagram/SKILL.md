---
name: diagram
description: Author clear, expressive architectural, sequence, class, state, and flowchart diagrams using standard Mermaid.js syntax.
agents: [coding, cowork, design]
---

# Diagramming Skill (Mermaid.js)

Design clear, intuitive architectural and procedural diagrams using standard Mermaid syntax.

## Supported Diagram Types & Guidelines

### 1. High-Level Architecture (Flowchart TD/LR)
- Group related services into descriptive subgraphs.
- Label arrows with explicit communication protocols (`HTTPS`, `gRPC`, `WebSocket`).

```mermaid
flowchart LR
    subgraph ClientLayer ["Client Layer"]
        Web["React Web Client"]
        Mobile["iOS/Android Apps"]
    end

    subgraph GatewayLayer ["Edge Gateway"]
        APIGW["Envoy API Gateway"]
    end

    subgraph ServiceMesh ["Core Microservices"]
        Auth["Auth Service"]
        Orders["Order Service"]
        Billing["Billing Service"]
    end

    Web -->|HTTPS/WSS| APIGW
    Mobile -->|HTTPS/WSS| APIGW
    APIGW -->|gRPC| Auth
    APIGW -->|gRPC| Orders
    Orders -->|gRPC| Billing
```

### 2. Distributed Execution Flow (Sequence Diagram)
- Use `actor`, `participant`, and activation lifelines (`activate`/`deactivate`).
- Show error branches with `alt` / `else` blocks.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App as Desktop Client
    participant Core as Agent Core
    participant VM as VM Bridge

    User->>App: Submits Prompt
    App->>Core: invoke(task)
    activate Core
    Core->>Core: Selects Skill (use_skill)
    Core->>VM: run_skill_script(render_docx.py)
    activate VM
    VM-->>Core: Returns ExitCode & Output Artifacts
    deactivate VM
    Core-->>App: Final Assistant Turn
    deactivate Core
    App-->>User: Renders Deliverable & Visual Preview
```
