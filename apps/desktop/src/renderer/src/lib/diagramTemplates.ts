import type { DiagramType } from '@flexcrew/core/types/diagram.js';

export interface DiagramBlueprint {
  id: string;
  title: string;
  subtitle: string;
  diagramType: DiagramType;
  source: string;
}

export const DIAGRAM_BLUEPRINTS: DiagramBlueprint[] = [
  {
    id: 'architecture',
    title: 'System Architecture',
    subtitle: 'Services, gateway, cache, and database',
    diagramType: 'flowchart',
    source: `flowchart TB
    Client["Web & Mobile Clients"] --> GW["API Gateway (TLS)"]
    subgraph Core["Application Services"]
        Auth["Auth Service (JWT)"]
        API["Core API Server"]
        Worker["Background Worker"]
    end
    subgraph Data["Data & Messaging"]
        DB[("PostgreSQL Primary")]
        Cache[("Redis Cache")]
        Queue[["Job Queue"]]
    end
    GW --> Auth
    GW --> API
    API --> Cache
    API --> DB
    API --> Queue
    Queue --> Worker
    Worker --> DB`,
  },
  {
    id: 'sequence',
    title: 'API Sequence Flow',
    subtitle: 'Auth token handshake and protected call',
    diagramType: 'sequence',
    source: `sequenceDiagram
    autonumber
    actor User
    participant App as Client App
    participant Auth as Auth Service
    participant API as Resource API
    participant DB as Database
    User->>App: Sign in with credentials
    App->>Auth: POST /oauth/token
    Auth->>DB: Verify user & roles
    DB-->>Auth: User record
    Auth-->>App: Access + Refresh JWT
    App->>API: GET /v1/projects (Bearer JWT)
    API->>DB: Query user projects
    DB-->>API: Rows
    API-->>App: 200 OK (JSON)`,
  },
  {
    id: 'er',
    title: 'Database ER Schema',
    subtitle: 'Users, workspaces, projects, and tasks',
    diagramType: 'er',
    source: `erDiagram
    USER ||--o{ MEMBERSHIP : belongs_to
    WORKSPACE ||--o{ MEMBERSHIP : has
    WORKSPACE ||--o{ PROJECT : owns
    PROJECT ||--o{ TASK : contains
    USER {
        uuid id PK
        string email UK
        string full_name
        timestamp created_at
    }
    WORKSPACE {
        uuid id PK
        string slug UK
        string name
    }
    PROJECT {
        uuid id PK
        uuid workspace_id FK
        string title
        string status
    }
    TASK {
        uuid id PK
        uuid project_id FK
        string title
        string priority
    }`,
  },
  {
    id: 'state',
    title: 'State Machine',
    subtitle: 'Order or job execution lifecycle',
    diagramType: 'state',
    source: `stateDiagram-v2
    [*] --> Draft
    Draft --> Queued : submit
    Queued --> Running : worker_claim
    Running --> Succeeded : complete
    Running --> Failed : error
    Failed --> Queued : retry
    Succeeded --> [*]`,
  },
  {
    id: 'mindmap',
    title: 'Product Mindmap',
    subtitle: 'Brainstorming & feature breakdown',
    diagramType: 'mindmap',
    source: `mindmap
  root((FlexCrew Launch))
    Product
      Diagram Studio
      Multi-page Tabs
      PNG SVG PDF Export
    Engineering
      Core Services
      Monaco Split View
      Validation Loop
    Growth
      Docs & Examples
      Templates Gallery`,
  },
  {
    id: 'gantt',
    title: 'Release Roadmap',
    subtitle: 'Milestones & delivery timeline',
    diagramType: 'gantt',
    source: `gantt
    title Release Schedule
    dateFormat YYYY-MM-DD
    section Core Engine
        Schema & Store        :done, a1, 2026-11-01, 4d
        Validator & Export    :active, a2, after a1, 4d
    section Desktop Studio
        Monaco Split Editor   :b1, after a2, 5d
        Visual Export Tests   :b2, after b1, 3d`,
  },
];

export const CODEBASE_DIAGRAM_PROMPTS = [
  {
    title: 'Map Repository Architecture',
    prompt: 'Inspect the selected workspace folder and generate a clear system architecture diagram showing packages, entrypoints, services, and data stores.',
  },
  {
    title: 'Generate Database ER Diagram',
    prompt: 'Search the workspace for database schemas, SQL migrations, or model types and create an erDiagram of the entities and relationships.',
  },
  {
    title: 'Trace Main Execution Flow',
    prompt: 'Inspect the core request or turn execution lifecycle in the workspace and build a detailed sequenceDiagram showing each component step.',
  },
];
