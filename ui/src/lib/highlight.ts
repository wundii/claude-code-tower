// Colours source code by its language. This module is the only one that knows the library
// behind it (highlight.js); only the languages listed here are loaded.

import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import go from 'highlight.js/lib/languages/go';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import makefile from 'highlight.js/lib/languages/makefile';
import php from 'highlight.js/lib/languages/php';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('css', css);
hljs.registerLanguage('diff', diff);
hljs.registerLanguage('dockerfile', dockerfile);
hljs.registerLanguage('go', go);
hljs.registerLanguage('ini', ini);
hljs.registerLanguage('java', java);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('makefile', makefile);
hljs.registerLanguage('php', php);
hljs.registerLanguage('python', python);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('yaml', yaml);

// Names Claude uses for a language that the library does not know by itself.
hljs.registerAliases(['mysql', 'mariadb', 'postgres', 'postgresql', 'sqlite'], {
  languageName: 'sql',
});
hljs.registerAliases(['shell', 'console'], { languageName: 'bash' });
hljs.registerAliases(['toml'], { languageName: 'ini' });
hljs.registerAliases(['golang'], { languageName: 'go' });
hljs.registerAliases(['svelte', 'vue'], { languageName: 'xml' });

/**
 * The code as HTML with a `<span class="hljs-…">` around each coloured part. Everything else
 * in it is escaped, so it is safe to put into the page. `null` for a language that is not
 * known: such code is shown as plain text.
 */
export function highlight(code: string, language: string): string | null {
  const name = language.toLowerCase();
  if (name === '' || !hljs.getLanguage(name)) return null;

  return hljs.highlight(code, { language: name, ignoreIllegals: true }).value;
}
