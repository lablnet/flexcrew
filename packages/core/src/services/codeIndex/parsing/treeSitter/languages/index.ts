import type { TreeSitterLanguage } from '../types.js';
import { c } from './c.js';
import { cpp } from './cpp.js';
import { csharp } from './csharp.js';
import { dart } from './dart.js';
import { go } from './go.js';
import { haskell } from './haskell.js';
import { java } from './java.js';
import { kotlin } from './kotlin.js';
import { lua } from './lua.js';
import { php } from './php.js';
import { python } from './python.js';
import { r } from './r.js';
import { ruby } from './ruby.js';
import { rust } from './rust.js';
import { scala } from './scala.js';
import { swift } from './swift.js';

/** Every language read with tree-sitter, by catalog id. One file per language holds its query. */
export const TREE_SITTER_LANGUAGES: Readonly<Record<string, TreeSitterLanguage>> = Object.fromEntries(
  [c, cpp, csharp, dart, go, haskell, java, kotlin, lua, php, python, r, ruby, rust, scala, swift].map(language => [language.id, language]),
);
