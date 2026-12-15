import {
  LanguageDescription,
  LanguageSupport,
  StreamLanguage,
  type StreamParser,
} from "@codemirror/language";
import type { Extension } from "@codemirror/state";

export const editorIndentColumns = 8;

export const languages = [
  ["plaintext", "Plain text"],
  ["markdown", "Markdown"],
  ["javascript", "JavaScript"],
  ["typescript", "TypeScript"],
  ["html", "HTML"],
  ["python", "Python"],
  ["go", "Go"],
  ["c", "C"],
  ["cpp", "C++"],
  ["java", "Java"],
  ["rust", "Rust"],
  ["latex", "LaTeX"],
] as const;

const languageAliases: Readonly<Record<string, string>> = {
  text: "plaintext",
  txt: "plaintext",
  md: "markdown",
  markdown: "markdown",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  javascript: "javascript",
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  cts: "typescript",
  typescript: "typescript",
  htm: "html",
  html: "html",
  py: "python",
  python: "python",
  go: "go",
  golang: "go",
  c: "c",
  h: "c",
  cpp: "cpp",
  "c++": "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hh: "cpp",
  hxx: "cpp",
  java: "java",
  rs: "rust",
  rust: "rust",
  tex: "latex",
  latex: "latex",
  bib: "latex",
};

export function resolveLanguageAlias(name: string): string {
  const normalized = name.trim().toLowerCase();
  return languageAliases[normalized] ?? normalized;
}

const markdownCodeLanguages: LanguageDescription[] = [
  LanguageDescription.of({
    name: "javascript",
    alias: ["js", "jsx", "mjs", "cjs"],
    load: async () =>
      (await import("@codemirror/lang-javascript")).javascript(),
  }),
  LanguageDescription.of({
    name: "typescript",
    alias: ["ts", "tsx", "mts", "cts"],
    load: async () =>
      (await import("@codemirror/lang-javascript")).javascript({
        typescript: true,
      }),
  }),
  LanguageDescription.of({
    name: "html",
    alias: ["htm"],
    load: async () => (await import("@codemirror/lang-html")).html(),
  }),
  LanguageDescription.of({
    name: "python",
    alias: ["py"],
    load: async () => (await import("@codemirror/lang-python")).python(),
  }),
  LanguageDescription.of({
    name: "go",
    alias: ["golang"],
    load: async () => (await import("@codemirror/lang-go")).go(),
  }),
  LanguageDescription.of({
    name: "c",
    alias: ["h"],
    load: async () => (await import("@codemirror/lang-cpp")).cpp(),
  }),
  LanguageDescription.of({
    name: "cpp",
    alias: ["c++", "cc", "cxx", "hpp", "hh", "hxx"],
    load: async () => (await import("@codemirror/lang-cpp")).cpp(),
  }),
  LanguageDescription.of({
    name: "java",
    load: async () => (await import("@codemirror/lang-java")).java(),
  }),
  LanguageDescription.of({
    name: "rust",
    alias: ["rs"],
    load: async () => (await import("@codemirror/lang-rust")).rust(),
  }),
  LanguageDescription.of({
    name: "latex",
    alias: ["tex", "bib"],
    load: loadLatexSupport,
  }),
];

async function loadLatexSupport(): Promise<LanguageSupport> {
  const { stex } = await import("@codemirror/legacy-modes/mode/stex");
  return new LanguageSupport(
    StreamLanguage.define(stex as unknown as StreamParser<unknown>),
  );
}

export async function loadEditorLanguage(language: string): Promise<Extension> {
  switch (language) {
    case "markdown": {
      const { markdown } = await import("@codemirror/lang-markdown");
      return markdown({ codeLanguages: markdownCodeLanguages });
    }
    case "javascript": {
      const { javascript } = await import("@codemirror/lang-javascript");
      return javascript();
    }
    case "typescript": {
      const { javascript } = await import("@codemirror/lang-javascript");
      return javascript({ typescript: true });
    }
    case "html": {
      const { html } = await import("@codemirror/lang-html");
      return html();
    }
    case "c":
    case "cpp": {
      const { cpp } = await import("@codemirror/lang-cpp");
      return cpp();
    }
    case "java": {
      const { java } = await import("@codemirror/lang-java");
      return java();
    }
    case "rust": {
      const { rust } = await import("@codemirror/lang-rust");
      return rust();
    }
    case "python": {
      const { python } = await import("@codemirror/lang-python");
      return python();
    }
    case "go": {
      const { go } = await import("@codemirror/lang-go");
      return go();
    }
    case "latex": {
      return loadLatexSupport();
    }
    default:
      return [];
  }
}
