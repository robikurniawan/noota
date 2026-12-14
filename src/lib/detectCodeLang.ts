/** Heuristic language detection for code blocks (no network). */
export function detectCodeLanguage(code: string): string | null {
  const src = code.trim();
  if (!src || src.length < 4) return null;

  if (/^\s*[{[]/.test(src) && /[}\]]\s*$/.test(src)) {
    try {
      JSON.parse(src);
      return "json";
    } catch {
      // continue
    }
  }

  if (
    /^(SELECT|INSERT|UPDATE|DELETE|WITH|CREATE|ALTER|DROP)\b/im.test(src) &&
    /\bFROM\b|\bINTO\b|\bTABLE\b|\bWHERE\b/i.test(src)
  ) {
    return "sql";
  }

  if (/^#!/.test(src) || /\b(echo|export|cd|sudo|npm|yarn|brew)\b/.test(src)) {
    return "shellscript";
  }

  if (
    /<\?php\b/.test(src) ||
    (/\bfunction\b/.test(src) && /\$\w+/.test(src) && /->/.test(src))
  ) {
    return "php";
  }

  if (
    /\b(fn\s+main|let\s+mut\b|impl\s+\w+|use\s+\w+::|pub\s+(fn|struct|enum))\b/.test(
      src,
    )
  ) {
    return "rust";
  }

  if (
    /\b(def\s+\w+\s*\(|import\s+\w+|from\s+\w+\s+import|print\(|elif\s+|self\.)/.test(
      src,
    )
  ) {
    return "python";
  }

  if (
    /\b(package\s+main|func\s+\w+\(|fmt\.|:=\s*)/.test(src) &&
    !/\b(const|let|var)\b/.test(src)
  ) {
    // Go isn't in the bundled highlighter list; fall through.
  }

  if (
    /\b(public\s+class|System\.out|void\s+main\s*\()/.test(src) &&
    !/[<>]/.test(src.slice(0, 40))
  ) {
    return "java";
  }

  if (/^\s*</.test(src) && /<\/?[a-zA-Z]/.test(src)) {
    if (/\b(className|useState|export\s+default\s+function)\b/.test(src)) {
      return src.includes(":") ? "tsx" : "jsx";
    }
    return "html";
  }

  if (
    /(--[\w-]+\s*:|^\s*[\.#@][\w-]+\s*\{|\bdisplay\s*:|@media\b)/m.test(src)
  ) {
    return "css";
  }

  if (
    /\b(interface\s+\w+|type\s+\w+\s*=|:\s*(string|number|boolean|void)\b|as\s+const\b)/.test(
      src,
    )
  ) {
    return src.includes("<") && /<\/?[A-Z]/.test(src) ? "tsx" : "typescript";
  }

  if (
    /\b(const|let|var|function|=>|console\.(log|error)|require\(|module\.exports)\b/.test(
      src,
    )
  ) {
    if (/\b(React|jsx|tsx)\b/.test(src) || /<[A-Z]\w*/.test(src)) {
      return "jsx";
    }
    return "javascript";
  }

  if (/^\s*#\s|^\s*-\s|\*\*[^*]+\*\*/m.test(src) && !/[{;}]/.test(src)) {
    return "markdown";
  }

  if (/^\s*\w+:\s/m.test(src) && !/[;{}]/.test(src) && src.includes("\n")) {
    return "yaml";
  }

  return null;
}
