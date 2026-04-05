import { main } from './cli/main.js';

export { main } from './cli/main.js';

const isRunDirectly = import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('index.js');
if (isRunDirectly) {
  main();
}