import type { ConnectorCategory, ConnectorPreset } from '../../types/connectors.js';

export const connectorCatalog: readonly ConnectorPreset[] = [
  {
    id: 'github',
    name: 'GitHub',
    icon: 'github',
    category: 'development',
    description: 'Inspect repositories, manage pull requests, search code, and track issues.',
    capabilities: [
      'Read, create, and update repository files',
      'Create, review, and comment on pull requests',
      'Search codebase and inspect commit histories',
      'Triage and manage issues and milestones',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-github'],
    fields: [
      {
        key: 'GITHUB_PERSONAL_ACCESS_TOKEN',
        label: 'Personal Access Token',
        type: 'secret',
        required: true,
        placeholder: 'ghp_...',
        helpText: 'Requires repo and read:org permissions.',
        externalLink: {
          label: 'Generate token on GitHub',
          url: 'https://github.com/settings/tokens/new?scopes=repo,read:org&description=FlexCrew%20Connector',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects your GitHub account to enable the agent to read and modify repositories and pull requests.',
      steps: [
        {
          step: 1,
          title: 'Generate Token',
          instruction: 'Open GitHub Developer Settings and generate a personal access token (classic or fine-grained) with "repo" and "read:org" scopes.',
          link: {
            label: 'GitHub Token Generator',
            url: 'https://github.com/settings/tokens/new?scopes=repo,read:org&description=FlexCrew%20Connector',
          },
        },
        {
          step: 2,
          title: 'Provide Token',
          instruction: 'Paste the generated token into the field below. Your token is encrypted and stored locally.',
        },
        {
          step: 3,
          title: 'Verify & Connect',
          instruction: 'Click "Test Connection" to introspect the available GitHub tools, then save to enable them.',
        },
      ],
    },
  },
  {
    id: 'gitlab',
    name: 'GitLab',
    icon: 'gitlab',
    category: 'development',
    description: 'Manage projects, merge requests, CI pipelines, and issues on GitLab.',
    capabilities: [
      'Read and write repository content and branches',
      'Create and inspect merge requests and discussions',
      'Monitor CI/CD pipeline statuses and job logs',
      'Search projects and manage issue trackers',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-gitlab'],
    fields: [
      {
        key: 'GITLAB_PERSONAL_ACCESS_TOKEN',
        label: 'Personal Access Token',
        type: 'secret',
        required: true,
        placeholder: 'glpat-...',
        helpText: 'Requires api and read_user scopes.',
        externalLink: {
          label: 'Generate token on GitLab',
          url: 'https://gitlab.com/-/user_settings/personal_access_tokens',
        },
      },
      {
        key: 'GITLAB_API_URL',
        label: 'GitLab API URL',
        type: 'text',
        required: false,
        placeholder: 'https://gitlab.com/api/v4',
        defaultValue: 'https://gitlab.com/api/v4',
        helpText: 'Leave default for gitlab.com or specify your self-hosted instance API URL.',
      },
    ],
    setupGuide: {
      overview: 'Connects your GitLab workspace to allow agents to interact with repositories, merge requests, and pipelines.',
      steps: [
        {
          step: 1,
          title: 'Generate GitLab Token',
          instruction: 'Visit GitLab Personal Access Tokens and create a token with "api" and "read_user" scopes.',
          link: {
            label: 'GitLab Token Page',
            url: 'https://gitlab.com/-/user_settings/personal_access_tokens',
          },
        },
        {
          step: 2,
          title: 'Enter Credentials',
          instruction: 'Paste your token and optionally provide your custom self-hosted instance URL.',
        },
        {
          step: 3,
          title: 'Test & Save',
          instruction: 'Test the connection to ensure repository tools are registered.',
        },
      ],
    },
  },
  {
    id: 'google-drive',
    name: 'Google Drive',
    icon: 'hard-drive',
    category: 'workspace',
    description: 'Search, read, and cross-reference files and documents in Google Drive.',
    capabilities: [
      'Search files and folders across your Google Drive',
      'Read content from Google Docs, Sheets, and PDFs',
      'Download and inspect shared team drive files',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-google-drive'],
    fields: [
      {
        key: 'GOOGLE_DRIVE_CREDENTIALS',
        label: 'OAuth Credentials / Service Account JSON',
        type: 'secret',
        required: true,
        placeholder: '{"installed":{...}}',
        helpText: 'Client secret JSON downloaded from Google Cloud Console.',
        externalLink: {
          label: 'Google Cloud Credentials',
          url: 'https://console.cloud.google.com/apis/credentials',
        },
      },
    ],
    setupGuide: {
      overview: 'Allows agents to search and read documents, spreadsheets, and presentations from Google Drive.',
      steps: [
        {
          step: 1,
          title: 'Create Google Cloud Project',
          instruction: 'Enable the Google Drive API in your Google Cloud Console and create OAuth Client ID or Service Account credentials.',
          link: {
            label: 'Google Cloud Console',
            url: 'https://console.cloud.google.com/apis/library/drive.googleapis.com',
          },
        },
        {
          step: 2,
          title: 'Paste Credentials',
          instruction: 'Paste the downloaded JSON credentials file content into the credentials field below.',
        },
        {
          step: 3,
          title: 'Save & Authorize',
          instruction: 'Test and connect to authorize read access to your drive.',
        },
      ],
    },
  },
  {
    id: 'google-workspace',
    name: 'Google Workspace',
    icon: 'mail',
    category: 'workspace',
    description: 'Interact with Gmail, Google Calendar events, and Google Meet meetings.',
    capabilities: [
      'Search and read email threads and drafts in Gmail',
      'Check calendar availability and schedule events',
      'Retrieve meeting links and attendees',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-google-workspace'],
    fields: [
      {
        key: 'GOOGLE_WORKSPACE_CREDENTIALS',
        label: 'Workspace OAuth Credentials JSON',
        type: 'secret',
        required: true,
        placeholder: '{"client_id":"...","client_secret":"..."}',
        helpText: 'OAuth client credentials with Gmail and Calendar scopes.',
        externalLink: {
          label: 'Google API Console',
          url: 'https://console.cloud.google.com/apis/credentials',
        },
      },
    ],
    setupGuide: {
      overview: 'Enables your AI agents to query emails, draft replies, and organize your calendar schedule.',
      steps: [
        {
          step: 1,
          title: 'Enable Gmail & Calendar APIs',
          instruction: 'Enable Gmail API and Google Calendar API in Google Cloud Console.',
          link: {
            label: 'Google Cloud Console',
            url: 'https://console.cloud.google.com/apis/dashboard',
          },
        },
        {
          step: 2,
          title: 'Configure OAuth Consent & Credentials',
          instruction: 'Create Desktop app OAuth credentials and paste the credentials JSON.',
        },
        {
          step: 3,
          title: 'Connect & Authorize',
          instruction: 'Save connection to activate email and calendar planning tools.',
        },
      ],
    },
  },
  {
    id: 'notion',
    name: 'Notion',
    icon: 'book-open',
    category: 'knowledge',
    description: 'Query databases, read and create pages, and search documentation in Notion.',
    capabilities: [
      'Search across all shared Notion pages and databases',
      'Read and parse page block structures and text',
      'Query and update structured database rows',
      'Append notes, tasks, and documentation to pages',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-notion'],
    fields: [
      {
        key: 'NOTION_API_KEY',
        label: 'Internal Integration Secret',
        type: 'secret',
        required: true,
        placeholder: 'secret_...',
        helpText: 'Internal integration token from notion.so/profile/integrations.',
        externalLink: {
          label: 'Notion Integrations',
          url: 'https://www.notion.so/profile/integrations',
        },
      },
    ],
    setupGuide: {
      overview: 'Turns your Notion workspace into a searchable and queryable knowledge base for the agent.',
      steps: [
        {
          step: 1,
          title: 'Create Integration',
          instruction: 'Visit the Notion integrations dashboard and create a new internal integration.',
          link: {
            label: 'Notion Integrations',
            url: 'https://www.notion.so/profile/integrations',
          },
        },
        {
          step: 2,
          title: 'Share Pages With Integration',
          instruction: 'In Notion, navigate to the top-level pages/databases you want the agent to access, click "...", then "Connect to", and select your integration.',
        },
        {
          step: 3,
          title: 'Enter Secret & Save',
          instruction: 'Paste the internal integration secret below, test, and save.',
        },
      ],
    },
  },
  {
    id: 'slack',
    name: 'Slack',
    icon: 'message-square',
    category: 'communication',
    description: 'Search conversation history, read channel messages, and send updates in Slack.',
    capabilities: [
      'Search public channels, threads, and user discussions',
      'Read recent messages and synthesize channel context',
      'Post messages or status updates to designated channels',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-slack'],
    fields: [
      {
        key: 'SLACK_BOT_TOKEN',
        label: 'Bot User OAuth Token',
        type: 'secret',
        required: true,
        placeholder: 'xoxb-...',
        helpText: 'Requires channels:read, channels:history, chat:write scopes.',
        externalLink: {
          label: 'Slack App Dashboard',
          url: 'https://api.slack.com/apps',
        },
      },
      {
        key: 'SLACK_TEAM_ID',
        label: 'Workspace / Team ID (Optional)',
        type: 'text',
        required: false,
        placeholder: 'T01234567',
        helpText: 'Your Slack Team ID (visible in Slack URL or workspace settings).',
      },
    ],
    setupGuide: {
      overview: 'Allows agents to look up team conversations, pull answers from Slack threads, and post notifications.',
      steps: [
        {
          step: 1,
          title: 'Create Slack App',
          instruction: 'Go to api.slack.com/apps, create an app in your workspace, and add Bot Token Scopes: channels:history, channels:read, chat:write.',
          link: {
            label: 'Slack Apps',
            url: 'https://api.slack.com/apps',
          },
        },
        {
          step: 2,
          title: 'Install to Workspace',
          instruction: 'Install the app to your workspace and copy the Bot User OAuth Token (starts with xoxb-).',
        },
        {
          step: 3,
          title: 'Invite Bot to Channels',
          instruction: 'Invite your bot to the channels you want it to participate in with "/invite @yourbot", then paste the token below.',
        },
      ],
    },
  },
  {
    id: 'zoom',
    name: 'Zoom',
    icon: 'video',
    category: 'communication',
    description: 'Retrieve meeting summaries, transcripts, recordings, and schedules.',
    capabilities: [
      'Fetch AI meeting summaries and action items',
      'Inspect meeting transcripts for spoken context and decisions',
      'List upcoming meetings and check attendees',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-zoom'],
    fields: [
      {
        key: 'ZOOM_ACCOUNT_ID',
        label: 'Server-to-Server Account ID',
        type: 'text',
        required: true,
        placeholder: '...',
        helpText: 'From Zoom App Marketplace Server-to-Server OAuth app.',
        externalLink: {
          label: 'Zoom App Marketplace',
          url: 'https://marketplace.zoom.us/develop/create',
        },
      },
      {
        key: 'ZOOM_CLIENT_ID',
        label: 'Client ID',
        type: 'text',
        required: true,
        placeholder: '...',
        helpText: 'App Client ID.',
      },
      {
        key: 'ZOOM_CLIENT_SECRET',
        label: 'Client Secret',
        type: 'secret',
        required: true,
        placeholder: '...',
        helpText: 'App Client Secret.',
      },
    ],
    setupGuide: {
      overview: 'Brings meeting transcripts and AI summaries into your agent context to extract meeting actions.',
      steps: [
        {
          step: 1,
          title: 'Create Zoom App',
          instruction: 'In Zoom App Marketplace, create a "Server-to-Server OAuth" app and grant scopes for meeting:read and recording:read.',
          link: {
            label: 'Zoom Marketplace',
            url: 'https://marketplace.zoom.us/develop/create',
          },
        },
        {
          step: 2,
          title: 'Copy Credentials',
          instruction: 'Copy your Account ID, Client ID, and Client Secret from the App Credentials tab.',
        },
        {
          step: 3,
          title: 'Save & Test',
          instruction: 'Enter credentials below and test connection.',
        },
      ],
    },
  },
  {
    id: 'dropbox',
    name: 'Dropbox',
    icon: 'archive',
    category: 'knowledge',
    description: 'Search, read, and manage files and folders in Dropbox.',
    capabilities: [
      'Search files and folders across personal and team Dropbox',
      'Read documents, spreadsheets, and markdown notes',
      'Download and upload project files directly',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-dropbox'],
    fields: [
      {
        key: 'DROPBOX_ACCESS_TOKEN',
        label: 'Dropbox Access Token',
        type: 'secret',
        required: true,
        placeholder: 'sl....',
        helpText: 'Generated from the Dropbox App Console.',
        externalLink: {
          label: 'Dropbox Developers',
          url: 'https://www.dropbox.com/developers/apps',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects Dropbox cloud storage to give your agent access to your documents and assets.',
      steps: [
        {
          step: 1,
          title: 'Create Dropbox App',
          instruction: 'Go to Dropbox App Console, create an app with "Full Dropbox" access and permissions files.metadata.read and files.content.read.',
          link: {
            label: 'Dropbox App Console',
            url: 'https://www.dropbox.com/developers/apps',
          },
        },
        {
          step: 2,
          title: 'Generate Access Token',
          instruction: 'In the settings tab of your app, click "Generate" under Generated access token.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Paste the token below and test connection.',
        },
      ],
    },
  },
  {
    id: 'linear',
    name: 'Linear',
    icon: 'check-square',
    category: 'development',
    description: 'Manage issues, projects, cycles, and backlog tracking in Linear.',
    capabilities: [
      'Search, create, and update Linear issues',
      'Assign tickets, change priority, and manage cycles',
      'Inspect project progress and milestone completion',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-linear'],
    fields: [
      {
        key: 'LINEAR_API_KEY',
        label: 'Personal API Key',
        type: 'secret',
        required: true,
        placeholder: 'lin_api_...',
        helpText: 'Generated from Linear Settings > Account > Security & Access.',
        externalLink: {
          label: 'Linear API Settings',
          url: 'https://linear.app/settings/api',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects Linear so agents can query sprints, file bug tickets, and update issue states.',
      steps: [
        {
          step: 1,
          title: 'Create Personal API Key',
          instruction: 'Go to Linear Settings > Account > API, and click "Create Key".',
          link: {
            label: 'Linear API Settings',
            url: 'https://linear.app/settings/api',
          },
        },
        {
          step: 2,
          title: 'Enter Key',
          instruction: 'Paste your API key below. Keys are encrypted and stored locally.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Test and save to activate Linear tools.',
        },
      ],
    },
  },
  {
    id: 'jira',
    name: 'Jira',
    icon: 'kanban',
    category: 'development',
    description: 'Search, create, and update issues and sprints in Atlassian Jira.',
    capabilities: [
      'Query and filter Jira issues with JQL',
      'Create issues, transition ticket statuses, and add comments',
      'Inspect active sprint tasks and backlogs',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-jira'],
    fields: [
      {
        key: 'JIRA_HOST',
        label: 'Atlassian Cloud URL',
        type: 'text',
        required: true,
        placeholder: 'https://your-domain.atlassian.net',
        helpText: 'The root URL of your Jira Cloud instance.',
      },
      {
        key: 'JIRA_EMAIL',
        label: 'Account Email',
        type: 'text',
        required: true,
        placeholder: 'you@company.com',
        helpText: 'The email associated with your Atlassian account.',
      },
      {
        key: 'JIRA_API_TOKEN',
        label: 'API Token',
        type: 'secret',
        required: true,
        placeholder: '...',
        helpText: 'Created from your Atlassian API token manager.',
        externalLink: {
          label: 'Atlassian API Tokens',
          url: 'https://id.atlassian.com/manage-profile/security/api-tokens',
        },
      },
    ],
    setupGuide: {
      overview: 'Brings Jira issues, sprint tracking, and project backlogs directly into your AI context.',
      steps: [
        {
          step: 1,
          title: 'Create API Token',
          instruction: 'Go to Atlassian API tokens and click "Create API token".',
          link: {
            label: 'Atlassian API Tokens',
            url: 'https://id.atlassian.com/manage-profile/security/api-tokens',
          },
        },
        {
          step: 2,
          title: 'Fill Host & Credentials',
          instruction: 'Enter your Jira Cloud URL, email address, and API token below.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Test the connection to ensure Jira tools are enabled.',
        },
      ],
    },
  },
  {
    id: 'figma',
    name: 'Figma',
    icon: 'figma',
    category: 'workspace',
    description: 'Inspect design files, components, tokens, and export vector/image assets.',
    capabilities: [
      'Read node hierarchies and layer styles from Figma files',
      'Extract design tokens, typography, and color variables',
      'Export vector SVG and image assets for code generation',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-figma'],
    fields: [
      {
        key: 'FIGMA_PERSONAL_ACCESS_TOKEN',
        label: 'Personal Access Token',
        type: 'secret',
        required: true,
        placeholder: 'figd_...',
        helpText: 'Generated in Figma Settings > Account > Personal access tokens.',
        externalLink: {
          label: 'Figma Token Docs',
          url: 'https://www.figma.com/developers/api#access-tokens',
        },
      },
    ],
    setupGuide: {
      overview: 'Allows the agent to inspect Figma files, pull design tokens, and generate matching UI code.',
      steps: [
        {
          step: 1,
          title: 'Generate Figma Token',
          instruction: 'In Figma, open Settings > Account and click "Generate personal access token".',
          link: {
            label: 'Figma Developer API',
            url: 'https://www.figma.com/developers/api#access-tokens',
          },
        },
        {
          step: 2,
          title: 'Paste Token',
          instruction: 'Enter the generated token below.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Test and save to activate Figma inspection tools.',
        },
      ],
    },
  },
  {
    id: 'postgres',
    name: 'PostgreSQL',
    icon: 'database',
    category: 'database',
    description: 'Inspect database schema, run analytical queries, and examine tables in PostgreSQL.',
    capabilities: [
      'Inspect tables, columns, indexes, and relations',
      'Execute read-only SQL queries and explain query plans',
      'Export structured query results for agent analysis',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-postgres'],
    fields: [
      {
        key: 'POSTGRES_CONNECTION_STRING',
        label: 'Database Connection URI',
        type: 'secret',
        required: true,
        placeholder: 'postgresql://user:password@localhost:5432/mydb',
        helpText: 'PostgreSQL connection URI. Read-only user recommended.',
      },
    ],
    setupGuide: {
      overview: 'Enables your AI agent to inspect Postgres schemas and run analytical SQL queries.',
      steps: [
        {
          step: 1,
          title: 'Prepare Connection String',
          instruction: 'Obtain your PostgreSQL connection string. Using a dedicated read-only role is recommended for security.',
        },
        {
          step: 2,
          title: 'Enter URI',
          instruction: 'Paste the URI below. The connection URI is encrypted and stored locally.',
        },
        {
          step: 3,
          title: 'Test Connection',
          instruction: 'Verify connectivity to ensure database tables can be listed.',
        },
      ],
    },
  },
  {
    id: 'sqlite',
    name: 'SQLite',
    icon: 'database',
    category: 'database',
    description: 'Query and inspect local SQLite database files directly from your workspace.',
    capabilities: [
      'Inspect table schemas and foreign key relationships',
      'Run read and write SQL statements against local SQLite databases',
      'Examine database tables and indexes',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-sqlite'],
    fields: [
      {
        key: 'SQLITE_DB_PATH',
        label: 'Database File Path',
        type: 'text',
        required: true,
        placeholder: './data.db',
        helpText: 'Relative or absolute path to your .sqlite / .db file.',
      },
    ],
    setupGuide: {
      overview: 'Allows the agent to query local SQLite database files in your project directory.',
      steps: [
        {
          step: 1,
          title: 'Locate Database File',
          instruction: 'Find the path to your SQLite database file relative to your project workspace.',
        },
        {
          step: 2,
          title: 'Enter Path',
          instruction: 'Type the database path in the field below.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Save connection to make SQLite query tools available.',
        },
      ],
    },
  },
  {
    id: 'supabase',
    name: 'Supabase',
    icon: 'database',
    category: 'database',
    description: 'Manage Supabase tables, execute SQL queries, and inspect project schemas.',
    capabilities: [
      'Query Postgres tables and relational data in Supabase',
      'Inspect database schemas and storage buckets',
      'Review edge functions and API configuration',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-supabase'],
    fields: [
      {
        key: 'SUPABASE_PROJECT_REF',
        label: 'Project Reference ID',
        type: 'text',
        required: true,
        placeholder: 'abcdefghijklmno',
        helpText: 'Your 20-character project ref from Supabase Dashboard URL.',
      },
      {
        key: 'SUPABASE_ACCESS_TOKEN',
        label: 'Personal Access Token',
        type: 'secret',
        required: true,
        placeholder: 'sbp_...',
        helpText: 'Access token from your Supabase Account Settings.',
        externalLink: {
          label: 'Supabase Access Tokens',
          url: 'https://supabase.com/dashboard/account/tokens',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects your Supabase backend to allow agents to explore schemas, query data, and assist in migrations.',
      steps: [
        {
          step: 1,
          title: 'Generate Supabase Token',
          instruction: 'Open Supabase Account Settings > Access Tokens and create a new personal access token.',
          link: {
            label: 'Supabase Dashboard Tokens',
            url: 'https://supabase.com/dashboard/account/tokens',
          },
        },
        {
          step: 2,
          title: 'Copy Project Reference',
          instruction: 'Copy your project reference ID from your Supabase project URL or settings.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Enter credentials below and test connection.',
        },
      ],
    },
  },
  {
    id: 'sentry',
    name: 'Sentry',
    icon: 'bug',
    category: 'development',
    description: 'Inspect application errors, stack traces, and issue frequencies from Sentry.',
    capabilities: [
      'Search unresolved issues, crashes, and exceptions',
      'Inspect stack traces and breadcrumbs to diagnose bugs',
      'Track error frequencies and affected user counts',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-sentry'],
    fields: [
      {
        key: 'SENTRY_AUTH_TOKEN',
        label: 'Auth Token',
        type: 'secret',
        required: true,
        placeholder: 'sntrys_...',
        helpText: 'User auth token with project:read and event:read scopes.',
        externalLink: {
          label: 'Sentry Auth Tokens',
          url: 'https://sentry.io/settings/account/api/auth-tokens/',
        },
      },
      {
        key: 'SENTRY_ORG',
        label: 'Organization Slug',
        type: 'text',
        required: true,
        placeholder: 'my-org',
        helpText: 'Your Sentry organization slug visible in URL.',
      },
    ],
    setupGuide: {
      overview: 'Allows the agent to search production errors, retrieve stack traces, and recommend code fixes.',
      steps: [
        {
          step: 1,
          title: 'Create Sentry Auth Token',
          instruction: 'In Sentry, navigate to User Settings > API > Auth Tokens and create a token with project:read and event:read scopes.',
          link: {
            label: 'Sentry API Tokens',
            url: 'https://sentry.io/settings/account/api/auth-tokens/',
          },
        },
        {
          step: 2,
          title: 'Provide Slug & Token',
          instruction: 'Enter your Sentry organization slug and token below.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Save to activate Sentry error triage tools.',
        },
      ],
    },
  },
  {
    id: 'brave-search',
    name: 'Brave Search',
    icon: 'search',
    category: 'knowledge',
    description: 'Real-time web search and local business queries via Brave Search API.',
    capabilities: [
      'Query live web search results and extract page snippets',
      'Perform local queries and business information searches',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-brave-search'],
    fields: [
      {
        key: 'BRAVE_API_KEY',
        label: 'Brave Search API Key',
        type: 'secret',
        required: true,
        placeholder: 'BSA...',
        helpText: 'API key from search.brave.com/app/dashboard.',
        externalLink: {
          label: 'Brave Search Dashboard',
          url: 'https://brave.com/search/api/',
        },
      },
    ],
    setupGuide: {
      overview: 'Equips your agent with live web search capabilities powered by the privacy-preserving Brave Search index.',
      steps: [
        {
          step: 1,
          title: 'Get Free API Key',
          instruction: 'Sign up at Brave Search API dashboard and generate an API key.',
          link: {
            label: 'Brave Search API',
            url: 'https://brave.com/search/api/',
          },
        },
        {
          step: 2,
          title: 'Enter Key',
          instruction: 'Paste the key below.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Test and save to activate web search.',
        },
      ],
    },
  },
  {
    id: 'puppeteer',
    name: 'Puppeteer Browser',
    icon: 'globe',
    category: 'development',
    description: 'Headless Chromium for web browsing, screenshots, and DOM inspection.',
    capabilities: [
      'Navigate to live web pages and capture full-page screenshots',
      'Click elements, fill forms, and evaluate JavaScript in page context',
      'Extract rendered DOM and inspect network requests',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-puppeteer'],
    fields: [],
    setupGuide: {
      overview: 'Spawns a local headless Chromium browser instance via npx. No API keys required.',
      steps: [
        {
          step: 1,
          title: 'No Configuration Needed',
          instruction: 'Puppeteer uses a local headless browser process. Simply click "Save & connect".',
        },
        {
          step: 2,
          title: 'Connect',
          instruction: 'Click "Test connection" to verify Chromium launch, then save.',
        },
      ],
    },
  },
  {
    id: 'gmail',
    name: 'Gmail',
    icon: 'mail',
    category: 'communication',
    description: 'Search email threads, read messages, draft replies, and send emails.',
    capabilities: [
      'Search, list, and read emails and message threads',
      'Draft responses and manage message labels',
      'Send emails and automate inbox workflows',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-gmail'],
    fields: [
      {
        key: 'GMAIL_CREDENTIALS',
        label: 'OAuth Client Credentials JSON',
        type: 'secret',
        required: true,
        placeholder: '{"installed":{"client_id":"...","client_secret":"..."}}',
        helpText: 'OAuth 2.0 Desktop app client secret JSON downloaded from Google Cloud Console.',
        externalLink: {
          label: 'Google Cloud Credentials',
          url: 'https://console.cloud.google.com/apis/credentials',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects your Gmail account to allow your agent to read, search, draft, and organize emails.',
      steps: [
        {
          step: 1,
          title: 'Enable Gmail API',
          instruction: 'Open Google Cloud Console, enable the Gmail API, and create an OAuth 2.0 Client ID with application type "Desktop app".',
          link: {
            label: 'Google Cloud Credentials',
            url: 'https://console.cloud.google.com/apis/credentials',
          },
        },
        {
          step: 2,
          title: 'Provide Credentials JSON',
          instruction: 'Download the OAuth Client JSON and paste its contents into the field below.',
        },
        {
          step: 3,
          title: 'Test & Connect',
          instruction: 'Click "Test Connection" to complete the OAuth authentication flow and verify access.',
        },
      ],
    },
  },
  {
    id: 'google-calendar',
    name: 'Google Calendar',
    icon: 'calendar',
    category: 'workspace',
    description: 'Schedule meetings, inspect calendars, create events, and check availability.',
    capabilities: [
      'List and search upcoming events across your calendars',
      'Create new calendar events and invite attendees',
      'Check team availability and resolve scheduling conflicts',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-google-calendar'],
    fields: [
      {
        key: 'GOOGLE_CALENDAR_CREDENTIALS',
        label: 'OAuth Client Credentials JSON',
        type: 'secret',
        required: true,
        placeholder: '{"installed":{"client_id":"...","client_secret":"..."}}',
        helpText: 'OAuth 2.0 Client secret JSON with Google Calendar API enabled.',
        externalLink: {
          label: 'Google Cloud Credentials',
          url: 'https://console.cloud.google.com/apis/credentials',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects Google Calendar to manage schedules, view upcoming meetings, and create events.',
      steps: [
        {
          step: 1,
          title: 'Enable Calendar API',
          instruction: 'Enable the Google Calendar API in Google Cloud Console and create an OAuth 2.0 Desktop Client ID.',
          link: {
            label: 'Google Cloud Credentials',
            url: 'https://console.cloud.google.com/apis/credentials',
          },
        },
        {
          step: 2,
          title: 'Provide Credentials',
          instruction: 'Paste the downloaded OAuth Client JSON into the field below.',
        },
        {
          step: 3,
          title: 'Verify Access',
          instruction: 'Test the connection to register calendar and event management tools.',
        },
      ],
    },
  },
  {
    id: 'google-docs',
    name: 'Google Docs',
    icon: 'file-text',
    category: 'workspace',
    description: 'Create, inspect, format, and append content to Google Docs.',
    capabilities: [
      'Read document text, headings, and outlines',
      'Create new documents and append formatted text',
      'Inspect revisions and document metadata',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-google-docs'],
    fields: [
      {
        key: 'GOOGLE_DOCS_CREDENTIALS',
        label: 'OAuth Client Credentials JSON',
        type: 'secret',
        required: true,
        placeholder: '{"installed":{"client_id":"...","client_secret":"..."}}',
        helpText: 'OAuth 2.0 Client credentials JSON with Google Docs API enabled.',
        externalLink: {
          label: 'Google Cloud Credentials',
          url: 'https://console.cloud.google.com/apis/credentials',
        },
      },
    ],
    setupGuide: {
      overview: 'Allows the agent to search, read, and write Google Docs documents directly.',
      steps: [
        {
          step: 1,
          title: 'Enable Google Docs API',
          instruction: 'Enable the Google Docs API in your Google Cloud Console project.',
          link: {
            label: 'Google Cloud Console',
            url: 'https://console.cloud.google.com/apis/library/docs.googleapis.com',
          },
        },
        {
          step: 2,
          title: 'Paste Credentials',
          instruction: 'Paste the client secret JSON credentials below.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Click "Test Connection" to authorize and enable document editing tools.',
        },
      ],
    },
  },
  {
    id: 'google-sheets',
    name: 'Google Sheets',
    icon: 'table',
    category: 'workspace',
    description: 'Read and write spreadsheet rows, manipulate cell ranges, and inspect sheets.',
    capabilities: [
      'Read spreadsheet data and inspect worksheet tabs',
      'Append rows, update cell ranges, and apply formulas',
      'Extract structured tabular data for agent analysis',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-google-sheets'],
    fields: [
      {
        key: 'GOOGLE_SHEETS_CREDENTIALS',
        label: 'OAuth Client Credentials JSON',
        type: 'secret',
        required: true,
        placeholder: '{"installed":{"client_id":"...","client_secret":"..."}}',
        helpText: 'OAuth 2.0 Client credentials JSON with Google Sheets API enabled.',
        externalLink: {
          label: 'Google Cloud Credentials',
          url: 'https://console.cloud.google.com/apis/credentials',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects Google Sheets to enable reading, updating, and analyzing spreadsheet rows.',
      steps: [
        {
          step: 1,
          title: 'Enable Google Sheets API',
          instruction: 'Enable Google Sheets API in Google Cloud Console and create Desktop OAuth credentials.',
          link: {
            label: 'Google Cloud Console',
            url: 'https://console.cloud.google.com/apis/library/sheets.googleapis.com',
          },
        },
        {
          step: 2,
          title: 'Provide Credentials',
          instruction: 'Paste the client JSON below.',
        },
        {
          step: 3,
          title: 'Save & Test',
          instruction: 'Verify connectivity to ensure spreadsheet mutation tools are available.',
        },
      ],
    },
  },
  {
    id: 'google-maps',
    name: 'Google Maps',
    icon: 'map-pin',
    category: 'knowledge',
    description: 'Geocode addresses, search places, calculate distances, and inspect venues.',
    capabilities: [
      'Search places, venues, and businesses nearby',
      'Geocode addresses and coordinates',
      'Calculate travel times and navigation directions',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-google-maps'],
    fields: [
      {
        key: 'GOOGLE_MAPS_API_KEY',
        label: 'Google Maps API Key',
        type: 'secret',
        required: true,
        placeholder: 'AIzaSy...',
        helpText: 'API key with Places API, Geocoding API, and Directions API enabled.',
        externalLink: {
          label: 'Google Maps Credentials',
          url: 'https://console.cloud.google.com/google/maps-apis/credentials',
        },
      },
    ],
    setupGuide: {
      overview: 'Enables geography, geocoding, route calculation, and place lookup tools via Google Maps Platform.',
      steps: [
        {
          step: 1,
          title: 'Create Maps API Key',
          instruction: 'Visit Google Maps Platform and create an API key with Places and Geocoding APIs enabled.',
          link: {
            label: 'Google Maps API Keys',
            url: 'https://console.cloud.google.com/google/maps-apis/credentials',
          },
        },
        {
          step: 2,
          title: 'Enter API Key',
          instruction: 'Paste the API key into the field below.',
        },
        {
          step: 3,
          title: 'Test Connection',
          instruction: 'Verify that address resolution and place search tools are active.',
        },
      ],
    },
  },
  {
    id: 'airtable',
    name: 'Airtable',
    icon: 'table',
    category: 'workspace',
    description: 'Query and update Airtable bases, inspect schemas, and manage records.',
    capabilities: [
      'Query, filter, and sort records across Airtable bases',
      'Create, update, and delete table records',
      'Inspect base schemas, tables, and field types',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', 'airtable-mcp-server'],
    fields: [
      {
        key: 'AIRTABLE_API_KEY',
        label: 'Personal Access Token',
        type: 'secret',
        required: true,
        placeholder: 'pat...',
        helpText: 'Personal Access Token with data.records:read and data.records:write scopes.',
        externalLink: {
          label: 'Airtable Token Generator',
          url: 'https://airtable.com/create/tokens',
        },
      },
      {
        key: 'AIRTABLE_BASE_ID',
        label: 'Default Base ID (Optional)',
        type: 'text',
        required: false,
        placeholder: 'app...',
        helpText: 'The 17-character base ID found in your Airtable base URL.',
      },
    ],
    setupGuide: {
      overview: 'Connects Airtable to read and mutate records, view bases, and validate table schemas.',
      steps: [
        {
          step: 1,
          title: 'Generate Airtable Token',
          instruction: 'Go to Airtable Developer Tokens and create a Personal Access Token with data.records read/write permissions.',
          link: {
            label: 'Airtable Tokens',
            url: 'https://airtable.com/create/tokens',
          },
        },
        {
          step: 2,
          title: 'Paste Credentials',
          instruction: 'Enter your access token and optional default base ID.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Test the connection to load Airtable record tools.',
        },
      ],
    },
  },
  {
    id: 'clickup',
    name: 'ClickUp',
    icon: 'layers',
    category: 'workspace',
    description: 'Manage spaces, lists, tasks, comments, and time tracking in ClickUp.',
    capabilities: [
      'Search and view tasks across spaces and folders',
      'Create, update, and assign tasks with due dates',
      'Add task comments and track logged time',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-clickup'],
    fields: [
      {
        key: 'CLICKUP_API_KEY',
        label: 'Personal API Token',
        type: 'secret',
        required: true,
        placeholder: 'pk_...',
        helpText: 'Personal API key from ClickUp Settings > Apps.',
        externalLink: {
          label: 'ClickUp Apps Settings',
          url: 'https://app.clickup.com/settings/apps',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects ClickUp to allow agents to search tasks, create items, update statuses, and log time.',
      steps: [
        {
          step: 1,
          title: 'Generate API Key',
          instruction: 'Open ClickUp Settings, navigate to Apps, and click Generate under API Token.',
          link: {
            label: 'ClickUp Apps',
            url: 'https://app.clickup.com/settings/apps',
          },
        },
        {
          step: 2,
          title: 'Enter Token',
          instruction: 'Paste your personal API token below.',
        },
        {
          step: 3,
          title: 'Test & Save',
          instruction: 'Click Test Connection to verify team and task access.',
        },
      ],
    },
  },
  {
    id: 'asana',
    name: 'Asana',
    icon: 'check-square',
    category: 'workspace',
    description: 'Track tasks, projects, milestones, and portfolios in Asana.',
    capabilities: [
      'List and search tasks across Asana projects',
      'Create and assign tasks with tags and deadlines',
      'Read project sections and task conversation history',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', 'asana-mcp-server'],
    fields: [
      {
        key: 'ASANA_ACCESS_TOKEN',
        label: 'Personal Access Token',
        type: 'secret',
        required: true,
        placeholder: '1/...',
        helpText: 'Generated in Asana Developer App Console.',
        externalLink: {
          label: 'Asana Developer Console',
          url: 'https://app.asana.com/0/developer-console',
        },
      },
    ],
    setupGuide: {
      overview: 'Allows your agent to read and organize Asana projects, sections, and task assignments.',
      steps: [
        {
          step: 1,
          title: 'Create Personal Access Token',
          instruction: 'Go to Asana Developer Console and generate a new Personal Access Token.',
          link: {
            label: 'Asana Developer Console',
            url: 'https://app.asana.com/0/developer-console',
          },
        },
        {
          step: 2,
          title: 'Enter Token',
          instruction: 'Paste the token into the field below.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Test the connection to register Asana management tools.',
        },
      ],
    },
  },
  {
    id: 'trello',
    name: 'Trello',
    icon: 'columns',
    category: 'workspace',
    description: 'Inspect boards, organize cards, update lists, and track checklists.',
    capabilities: [
      'Read boards, lists, and cards',
      'Create new cards, move cards between lists, and update checklists',
      'Manage labels, members, and due dates',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-trello'],
    fields: [
      {
        key: 'TRELLO_API_KEY',
        label: 'Trello Developer API Key',
        type: 'secret',
        required: true,
        placeholder: '...',
        helpText: 'API key from Trello Power-Up Admin portal.',
        externalLink: {
          label: 'Trello App Key',
          url: 'https://trello.com/app-key',
        },
      },
      {
        key: 'TRELLO_TOKEN',
        label: 'Trello User Token',
        type: 'secret',
        required: true,
        placeholder: 'ATTA...',
        helpText: 'User token authorized on the Trello App Key page.',
      },
    ],
    setupGuide: {
      overview: 'Integrates Trello boards, cards, checklists, and workflows into your agent workspace.',
      steps: [
        {
          step: 1,
          title: 'Get Trello API Key & Token',
          instruction: 'Visit Trello App Key portal to get your developer API key and generate a token.',
          link: {
            label: 'Trello Developer Portal',
            url: 'https://trello.com/app-key',
          },
        },
        {
          step: 2,
          title: 'Provide Credentials',
          instruction: 'Paste your API key and User Token below.',
        },
        {
          step: 3,
          title: 'Test & Connect',
          instruction: 'Verify board access to register card and list tools.',
        },
      ],
    },
  },
  {
    id: 'confluence',
    name: 'Confluence',
    icon: 'book-open',
    category: 'knowledge',
    description: 'Search spaces, read pages, extract documentation, and draft articles.',
    capabilities: [
      'Search documentation across Confluence spaces using CQL',
      'Read and summarize page contents and attachments',
      'Create and publish knowledge base pages',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@atlassian/confluence-mcp-server'],
    fields: [
      {
        key: 'CONFLUENCE_DOMAIN',
        label: 'Atlassian Domain',
        type: 'text',
        required: true,
        placeholder: 'your-company.atlassian.net',
        helpText: 'Your Atlassian Cloud site domain.',
      },
      {
        key: 'CONFLUENCE_EMAIL',
        label: 'Account Email',
        type: 'text',
        required: true,
        placeholder: 'user@company.com',
        helpText: 'Email address associated with your Atlassian account.',
      },
      {
        key: 'CONFLUENCE_API_TOKEN',
        label: 'Atlassian API Token',
        type: 'secret',
        required: true,
        placeholder: 'ATATT...',
        helpText: 'Atlassian API token created in your profile security settings.',
        externalLink: {
          label: 'Atlassian API Tokens',
          url: 'https://id.atlassian.com/manage-profile/security/api-tokens',
        },
      },
    ],
    setupGuide: {
      overview: 'Enables deep knowledge search and document retrieval across Confluence workspaces.',
      steps: [
        {
          step: 1,
          title: 'Generate Atlassian Token',
          instruction: 'Create an API token in your Atlassian Security Profile.',
          link: {
            label: 'Atlassian Token Generator',
            url: 'https://id.atlassian.com/manage-profile/security/api-tokens',
          },
        },
        {
          step: 2,
          title: 'Fill Credentials',
          instruction: 'Provide your domain, account email, and token.',
        },
        {
          step: 3,
          title: 'Verify Tools',
          instruction: 'Test connection to enable Confluence CQL search and page extraction tools.',
        },
      ],
    },
  },
  {
    id: 'discord',
    name: 'Discord',
    icon: 'message-square',
    category: 'communication',
    description: 'Send notifications, read channel messages, and interact in Discord servers.',
    capabilities: [
      'Send messages and markdown alerts to Discord channels',
      'Read channel chat history and active threads',
      'Automate status updates and notifications',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-discord'],
    fields: [
      {
        key: 'DISCORD_BOT_TOKEN',
        label: 'Discord Bot Token',
        type: 'secret',
        required: true,
        placeholder: 'MTA...',
        helpText: 'Bot token from Discord Developer Portal with Message Content Intent enabled.',
        externalLink: {
          label: 'Discord Developer Portal',
          url: 'https://discord.com/developers/applications',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects a Discord bot to read channel messages and dispatch announcements or notifications.',
      steps: [
        {
          step: 1,
          title: 'Create Discord Bot',
          instruction: 'Create an Application in the Discord Developer Portal, add a Bot, and copy the Bot Token.',
          link: {
            label: 'Discord Developer Portal',
            url: 'https://discord.com/developers/applications',
          },
        },
        {
          step: 2,
          title: 'Paste Bot Token',
          instruction: 'Paste the bot token below.',
        },
        {
          step: 3,
          title: 'Test & Save',
          instruction: 'Verify connectivity to ensure channel interaction tools are ready.',
        },
      ],
    },
  },
  {
    id: 'stripe',
    name: 'Stripe',
    icon: 'credit-card',
    category: 'workspace',
    description: 'Inspect payments, customers, subscriptions, invoices, and payouts.',
    capabilities: [
      'Search and view customer accounts and subscriptions',
      'Inspect invoice statuses, charges, and payment intents',
      'Check account balance, payouts, and dispute events',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@stripe/mcp'],
    fields: [
      {
        key: 'STRIPE_SECRET_KEY',
        label: 'Secret Key / Restricted Key',
        type: 'secret',
        required: true,
        placeholder: 'sk_... or rk_...',
        helpText: 'Secret key or restricted API key from your Stripe Dashboard.',
        externalLink: {
          label: 'Stripe API Keys',
          url: 'https://dashboard.stripe.com/apikeys',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects Stripe to query billing status, customer records, invoices, and balance details.',
      steps: [
        {
          step: 1,
          title: 'Get Stripe API Key',
          instruction: 'Visit the Stripe Dashboard API Keys page and copy a Secret or Restricted Key.',
          link: {
            label: 'Stripe Dashboard',
            url: 'https://dashboard.stripe.com/apikeys',
          },
        },
        {
          step: 2,
          title: 'Enter Key',
          instruction: 'Paste your secret or restricted key into the field below.',
        },
        {
          step: 3,
          title: 'Verify Tools',
          instruction: 'Test the connection to register Stripe inspection tools.',
        },
      ],
    },
  },
  {
    id: 'hubspot',
    name: 'HubSpot',
    icon: 'users',
    category: 'workspace',
    description: 'Search contacts, companies, deals, tickets, and CRM engagement logs.',
    capabilities: [
      'Search and manage CRM contacts, companies, and deals',
      'Inspect deal pipelines and stages',
      'Log notes, meetings, and activity events',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-hubspot'],
    fields: [
      {
        key: 'HUBSPOT_ACCESS_TOKEN',
        label: 'Private App Access Token',
        type: 'secret',
        required: true,
        placeholder: 'pat-na1-...',
        helpText: 'Private App access token created in HubSpot Settings > Integrations.',
        externalLink: {
          label: 'HubSpot Private Apps',
          url: 'https://app.hubspot.com/settings/integrations/private-apps',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects your HubSpot CRM to search contacts, view pipelines, and manage deals.',
      steps: [
        {
          step: 1,
          title: 'Create Private App',
          instruction: 'Navigate to HubSpot Settings > Integrations > Private Apps and create an app with CRM scopes.',
          link: {
            label: 'HubSpot Private Apps',
            url: 'https://app.hubspot.com/settings/integrations/private-apps',
          },
        },
        {
          step: 2,
          title: 'Paste Access Token',
          instruction: 'Copy and paste the generated private app access token below.',
        },
        {
          step: 3,
          title: 'Test & Connect',
          instruction: 'Test the connection to register CRM query and mutation tools.',
        },
      ],
    },
  },
  {
    id: 'zendesk',
    name: 'Zendesk',
    icon: 'headphones',
    category: 'communication',
    description: 'Triage customer tickets, reply to inquiries, and inspect user histories.',
    capabilities: [
      'Search, view, and filter customer support tickets',
      'Add public comments and internal agent notes',
      'Inspect requester details, ticket tags, and priority',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', 'zendesk-mcp-server'],
    fields: [
      {
        key: 'ZENDESK_SUBDOMAIN',
        label: 'Zendesk Subdomain',
        type: 'text',
        required: true,
        placeholder: 'mycompany',
        helpText: 'The subdomain of your Zendesk account (mycompany.zendesk.com).',
      },
      {
        key: 'ZENDESK_EMAIL',
        label: 'Agent Email',
        type: 'text',
        required: true,
        placeholder: 'support@mycompany.com',
        helpText: 'Email address of the authenticated Zendesk agent.',
      },
      {
        key: 'ZENDESK_API_TOKEN',
        label: 'Zendesk API Token',
        type: 'secret',
        required: true,
        placeholder: '...',
        helpText: 'API token generated in Zendesk Admin Center > Apps & Integrations > API.',
        externalLink: {
          label: 'Zendesk API Token Docs',
          url: 'https://support.zendesk.com/hc/en-us/articles/4408889114522',
        },
      },
    ],
    setupGuide: {
      overview: 'Allows the agent to search tickets, draft responses, and manage support workflows.',
      steps: [
        {
          step: 1,
          title: 'Generate API Token',
          instruction: 'Open Zendesk Admin Center, go to Apps and integrations > API, and add a new API token.',
        },
        {
          step: 2,
          title: 'Enter Credentials',
          instruction: 'Provide your Zendesk subdomain, agent email, and API token.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Click Test Connection to verify ticket tools.',
        },
      ],
    },
  },
  {
    id: 'shopify',
    name: 'Shopify',
    icon: 'shopping-bag',
    category: 'workspace',
    description: 'Query store inventory, products, orders, customers, and collections.',
    capabilities: [
      'Search and view products, variants, and stock levels',
      'Inspect customer orders, fulfillments, and shipping status',
      'Retrieve collections and store policy settings',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@shopify/mcp-server'],
    fields: [
      {
        key: 'SHOPIFY_SHOP_DOMAIN',
        label: 'Store Domain',
        type: 'text',
        required: true,
        placeholder: 'my-store.myshopify.com',
        helpText: 'Your Shopify store domain URL.',
      },
      {
        key: 'SHOPIFY_ACCESS_TOKEN',
        label: 'Admin API Access Token',
        type: 'secret',
        required: true,
        placeholder: 'shpat_...',
        helpText: 'Custom app Admin API access token with read_products and read_orders scopes.',
        externalLink: {
          label: 'Shopify Admin API Tokens',
          url: 'https://shopify.dev/docs/apps/auth/admin-app-access-tokens',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects your Shopify store to inspect products, inventory, orders, and customer details.',
      steps: [
        {
          step: 1,
          title: 'Create Custom App',
          instruction: 'In your Shopify Admin, go to Settings > Apps and sales channels > Develop apps, and create a custom app.',
        },
        {
          step: 2,
          title: 'Configure Scopes & Token',
          instruction: 'Grant Admin API scopes (products, orders) and reveal the access token.',
        },
        {
          step: 3,
          title: 'Save & Test',
          instruction: 'Enter your domain and token, then test the connection.',
        },
      ],
    },
  },
  {
    id: 'redis',
    name: 'Redis',
    icon: 'zap',
    category: 'database',
    description: 'Inspect keys, get/set data structures, inspect TTLs, and view cache stats.',
    capabilities: [
      'Search keys by pattern and check types and TTLs',
      'Read and update strings, hashes, sets, and sorted sets',
      'Inspect memory usage and server statistics',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-redis'],
    fields: [
      {
        key: 'REDIS_URL',
        label: 'Redis Connection URL',
        type: 'secret',
        required: true,
        placeholder: 'redis://localhost:6379',
        defaultValue: 'redis://localhost:6379',
        helpText: 'Redis URL including authentication if required (e.g. redis://default:secret@host:6379).',
      },
    ],
    setupGuide: {
      overview: 'Connects to a local or hosted Redis instance for cache introspection and key-value management.',
      steps: [
        {
          step: 1,
          title: 'Provide Connection URL',
          instruction: 'Enter the Redis connection string for your local server or cloud instance (e.g. Upstash, Redis Cloud).',
        },
        {
          step: 2,
          title: 'Test Connection',
          instruction: 'Click Test Connection to execute a PING and introspect key management tools.',
        },
      ],
    },
  },
  {
    id: 'mongodb',
    name: 'MongoDB',
    icon: 'database',
    category: 'database',
    description: 'Query collections, inspect schemas, run aggregations, and update documents.',
    capabilities: [
      'List databases, collections, and indexes',
      'Execute find queries and aggregation pipelines',
      'Insert and update documents with query filtering',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-mongodb'],
    fields: [
      {
        key: 'MONGODB_URI',
        label: 'MongoDB Connection String',
        type: 'secret',
        required: true,
        placeholder: 'mongodb+srv://user:pass@cluster.mongodb.net/',
        helpText: 'MongoDB connection string (Standard or Atlas SRV format).',
        externalLink: {
          label: 'MongoDB Atlas',
          url: 'https://cloud.mongodb.com/',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects to MongoDB databases to inspect collections, run queries, and aggregate data.',
      steps: [
        {
          step: 1,
          title: 'Get Connection URI',
          instruction: 'Copy your connection string from MongoDB Atlas or your self-hosted MongoDB instance.',
          link: {
            label: 'MongoDB Atlas',
            url: 'https://cloud.mongodb.com/',
          },
        },
        {
          step: 2,
          title: 'Enter URI',
          instruction: 'Paste the URI below with appropriate credentials and database name.',
        },
        {
          step: 3,
          title: 'Test & Connect',
          instruction: 'Test the connection to load database and collection tools.',
        },
      ],
    },
  },
  {
    id: 'docker',
    name: 'Docker',
    icon: 'box',
    category: 'development',
    description: 'Inspect containers, view logs, start/stop services, and check images.',
    capabilities: [
      'List active and stopped containers and view status',
      'Stream container logs and inspect exit codes',
      'Start, stop, restart, and inspect Docker compose containers',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-docker'],
    fields: [
      {
        key: 'DOCKER_HOST',
        label: 'Docker Host / Socket (Optional)',
        type: 'text',
        required: false,
        placeholder: 'unix:///var/run/docker.sock',
        helpText: 'Leave blank to use the standard local Docker daemon socket.',
      },
    ],
    setupGuide: {
      overview: 'Enables your agent to inspect running containers, view logs, and troubleshoot local services.',
      steps: [
        {
          step: 1,
          title: 'Verify Docker Daemon',
          instruction: 'Ensure Docker Desktop or the Docker daemon is running on your machine.',
        },
        {
          step: 2,
          title: 'Connect',
          instruction: 'Click "Test Connection" to confirm Docker socket access, then save.',
        },
      ],
    },
  },
  {
    id: 'kubernetes',
    name: 'Kubernetes',
    icon: 'cloud',
    category: 'development',
    description: 'Inspect pods, deployments, services, namespaces, and cluster logs.',
    capabilities: [
      'List pods, deployments, and services across namespaces',
      'Stream and search pod container logs',
      'Inspect cluster events, configmaps, and rollout status',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-kubernetes'],
    fields: [
      {
        key: 'KUBECONFIG',
        label: 'Kubeconfig File Path (Optional)',
        type: 'text',
        required: false,
        placeholder: '~/.kube/config',
        helpText: 'Leave empty to use your default ~/.kube/config cluster configuration.',
      },
    ],
    setupGuide: {
      overview: 'Allows the agent to monitor Kubernetes clusters, inspect pod status, and read container logs.',
      steps: [
        {
          step: 1,
          title: 'Configure Kubeconfig',
          instruction: 'Ensure your kubectl context is pointing to the desired cluster.',
        },
        {
          step: 2,
          title: 'Connect & Verify',
          instruction: 'Click Test Connection to introspect cluster tools and namespace access.',
        },
      ],
    },
  },
  {
    id: 'aws',
    name: 'AWS',
    icon: 'cloud',
    category: 'development',
    description: 'Explore S3 buckets, inspect Lambda functions, and query CloudWatch.',
    capabilities: [
      'List and search S3 buckets and inspect objects',
      'View Lambda function configurations and metrics',
      'Query CloudWatch log groups and EC2 instances',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@aws/mcp-server'],
    fields: [
      {
        key: 'AWS_ACCESS_KEY_ID',
        label: 'AWS Access Key ID',
        type: 'secret',
        required: true,
        placeholder: 'AKIA...',
        helpText: 'AWS IAM access key ID with read permissions.',
      },
      {
        key: 'AWS_SECRET_ACCESS_KEY',
        label: 'AWS Secret Access Key',
        type: 'secret',
        required: true,
        placeholder: '...',
        helpText: 'AWS IAM secret access key.',
        externalLink: {
          label: 'AWS IAM Credentials',
          url: 'https://console.aws.amazon.com/iam/home#/security_credentials',
        },
      },
      {
        key: 'AWS_REGION',
        label: 'Default AWS Region',
        type: 'text',
        required: false,
        placeholder: 'us-east-1',
        defaultValue: 'us-east-1',
        helpText: 'Target AWS region for API requests.',
      },
    ],
    setupGuide: {
      overview: 'Connects AWS cloud services to inspect infrastructure, cloud storage, and monitoring logs.',
      steps: [
        {
          step: 1,
          title: 'Generate IAM Credentials',
          instruction: 'Create an IAM user with programmatic access and necessary read permissions in AWS Console.',
          link: {
            label: 'AWS IAM Security Credentials',
            url: 'https://console.aws.amazon.com/iam/home#/security_credentials',
          },
        },
        {
          step: 2,
          title: 'Enter Keys',
          instruction: 'Paste your Access Key ID and Secret Access Key below.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Test the connection to register AWS infrastructure inspection tools.',
        },
      ],
    },
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    icon: 'cloud',
    category: 'development',
    description: 'Manage DNS zones, inspect Workers, KV namespaces, and R2 buckets.',
    capabilities: [
      'Query and edit DNS zone records',
      'Inspect Workers deployments, routes, and logs',
      'View KV namespaces and R2 storage buckets',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@cloudflare/mcp-server-cloudflare'],
    fields: [
      {
        key: 'CLOUDFLARE_API_TOKEN',
        label: 'Cloudflare API Token',
        type: 'secret',
        required: true,
        placeholder: '...',
        helpText: 'API token with Zone, Workers, and DNS permissions.',
        externalLink: {
          label: 'Cloudflare API Tokens',
          url: 'https://dash.cloudflare.com/profile/api-tokens',
        },
      },
      {
        key: 'CLOUDFLARE_ACCOUNT_ID',
        label: 'Cloudflare Account ID',
        type: 'text',
        required: true,
        placeholder: '...',
        helpText: 'Found on the right sidebar of your Cloudflare dashboard overview.',
      },
    ],
    setupGuide: {
      overview: 'Allows the agent to manage Cloudflare DNS, deploy Workers, and query edge infrastructure.',
      steps: [
        {
          step: 1,
          title: 'Create Cloudflare Token',
          instruction: 'Visit the Cloudflare API Tokens page and create a token with DNS and Workers permissions.',
          link: {
            label: 'Cloudflare Tokens',
            url: 'https://dash.cloudflare.com/profile/api-tokens',
          },
        },
        {
          step: 2,
          title: 'Provide Credentials',
          instruction: 'Enter your API token and Account ID below.',
        },
        {
          step: 3,
          title: 'Test & Save',
          instruction: 'Verify connectivity to register Cloudflare edge management tools.',
        },
      ],
    },
  },
  {
    id: 'todoist',
    name: 'Todoist',
    icon: 'list-todo',
    category: 'workspace',
    description: 'Organize tasks, manage projects, set priorities, and track to-dos.',
    capabilities: [
      'Search, view, and complete tasks',
      'Create new tasks with due dates, priority, and project',
      'Manage project sections and labels',
    ],
    transport: 'stdio',
    command: 'npx',
    defaultArgs: ['-y', '@modelcontextprotocol/server-todoist'],
    fields: [
      {
        key: 'TODOIST_API_TOKEN',
        label: 'Todoist API Token',
        type: 'secret',
        required: true,
        placeholder: '0123456789abcdef...',
        helpText: 'Personal API token from Todoist Settings > Integrations > Developer.',
        externalLink: {
          label: 'Todoist Developer Settings',
          url: 'https://app.todoist.com/app/settings/integrations/developer',
        },
      },
    ],
    setupGuide: {
      overview: 'Connects Todoist to manage personal tasks, projects, priorities, and daily to-do lists.',
      steps: [
        {
          step: 1,
          title: 'Get API Token',
          instruction: 'Open Todoist Settings > Integrations > Developer and copy your API token.',
          link: {
            label: 'Todoist Settings',
            url: 'https://app.todoist.com/app/settings/integrations/developer',
          },
        },
        {
          step: 2,
          title: 'Enter Token',
          instruction: 'Paste the API token into the field below.',
        },
        {
          step: 3,
          title: 'Connect',
          instruction: 'Click Test Connection to register Todoist task tools.',
        },
      ],
    },
  },
  {
    id: 'custom',
    name: 'Custom MCP Connector',
    icon: 'plug',
    category: 'custom',
    description: 'Connect any local command-line MCP server or remote HTTP/SSE endpoint.',
    capabilities: [
      'Run any custom CLI executable (npx, uvx, python, docker, binary)',
      'Connect to remote MCP servers over HTTP or SSE',
      'Inject arbitrary environment variables or request headers',
    ],
    transport: 'stdio',
    fields: [],
    setupGuide: {
      overview: 'Configures a custom Model Context Protocol connection for proprietary services or specialized tools.',
      steps: [
        {
          step: 1,
          title: 'Choose Transport',
          instruction: 'Select "Local executable" for command-line tools or "HTTP/SSE" for remote server endpoints.',
        },
        {
          step: 2,
          title: 'Enter Command or URL',
          instruction: 'Provide the executable command with arguments, or the remote server endpoint URL.',
        },
        {
          step: 3,
          title: 'Add Authentication',
          instruction: 'Optionally add environment variables or HTTP headers for authentication.',
        },
      ],
    },
  },
];

export function getConnectorCatalog(): readonly ConnectorPreset[] {
  return connectorCatalog;
}

export function getConnectorPreset(id: string): ConnectorPreset | undefined {
  return connectorCatalog.find(preset => preset.id === id);
}

export function getPresetsByCategory(category: ConnectorCategory): ConnectorPreset[] {
  return connectorCatalog.filter(preset => preset.category === category);
}

