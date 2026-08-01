import { remoteUnavailable } from '../remoteUnavailable.js';
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { ProjectMatch } from '../../types/system.js';

const detectProjectTypeSchema = z.object({});

export class DetectProjectTypeTool extends CoreTool<typeof detectProjectTypeSchema> {
  name = 'detect_project_type';
  description = 'Scan the workspace root to check for build files (like Cargo.toml, package.json, go.mod) and suggest compiler/test runner commands.';
  schema = detectProjectTypeSchema;

  async _call(): Promise<string> {
    if (this.workspace.remote) return remoteUnavailable(this.name, 'ls and read_file on package.json, Cargo.toml or similar');
    const ws = this.workspace;

    const indicators: ProjectMatch[] = [
      { file: 'Cargo.toml', language: 'Rust', framework: 'Cargo', buildCmd: 'cargo build', testCmd: 'cargo test' },
      { file: 'go.mod', language: 'Go', framework: 'Go Modules', buildCmd: 'go build ./...', testCmd: 'go test ./...' },
      { file: 'package.json', language: 'JavaScript/TypeScript', framework: 'Node.js', buildCmd: 'npm run build', testCmd: 'npm test' },
      { file: 'requirements.txt', language: 'Python', framework: 'pip', buildCmd: 'pip install -r requirements.txt', testCmd: 'pytest or python -m unittest' },
      { file: 'pyproject.toml', language: 'Python', framework: 'Poetry/Flit/Build', buildCmd: 'poetry build', testCmd: 'poetry run pytest' },
      { file: 'setup.py', language: 'Python', framework: 'Setuptools', buildCmd: 'python setup.py build', testCmd: 'python setup.py test' },
      { file: 'Makefile', language: 'C/C++ or Generic', framework: 'Make', buildCmd: 'make', testCmd: 'make test' },
      { file: 'CMakeLists.txt', language: 'C/C++', framework: 'CMake', buildCmd: 'cmake --build build', testCmd: 'ctest' },
      { file: 'mix.exs', language: 'Elixir', framework: 'Mix', buildCmd: 'mix compile', testCmd: 'mix test' },
      { file: 'Gemfile', language: 'Ruby', framework: 'Bundler', buildCmd: 'bundle install', testCmd: 'bundle exec rake' },
      { file: 'pom.xml', language: 'Java', framework: 'Maven', buildCmd: 'mvn compile', testCmd: 'mvn test' },
      { file: 'build.gradle', language: 'Java/Kotlin', framework: 'Gradle', buildCmd: 'gradle build', testCmd: 'gradle test' }
    ];

    const detected: ProjectMatch[] = [];

    for (const ind of indicators) {
      const fullPath = path.join(ws.root, ind.file);
      if (fs.existsSync(fullPath)) {
        detected.push(ind);
      }
    }

    if (detected.length === 0) {
      return `No standard build configuration files (Cargo.toml, package.json, go.mod, pyproject.toml, etc.) detected in the workspace root.`;
    }

    const lines = detected.map(d => {
      return `- **${d.language}** (via \`${d.file}\`): Uses ${d.framework}. Recommended build: \`${d.buildCmd}\`, tests: \`${d.testCmd}\``;
    });

    return [
      `--- Detected Project Environments ---`,
      ...lines
    ].join('\n');
  }
}
