import { describe, expect, it } from "vitest";
import {
  editorIndentColumns,
  languages,
  loadEditorLanguage,
  resolveLanguageAlias,
} from "./languages";

describe("editor languages", () => {
  it("offers only the reviewed language set", () => {
    expect(languages).toEqual([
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
    ]);
  });

  it("resolves common fence aliases to canonical language identifiers", () => {
    expect(resolveLanguageAlias("JS")).toBe("javascript");
    expect(resolveLanguageAlias("tsx")).toBe("typescript");
    expect(resolveLanguageAlias("py")).toBe("python");
    expect(resolveLanguageAlias("golang")).toBe("go");
    expect(resolveLanguageAlias("c++")).toBe("cpp");
    expect(resolveLanguageAlias("rs")).toBe("rust");
    expect(resolveLanguageAlias("tex")).toBe("latex");
    expect(resolveLanguageAlias("bib")).toBe("latex");
    expect(resolveLanguageAlias("md")).toBe("markdown");
    expect(resolveLanguageAlias("unknown")).toBe("unknown");
  });

  it("uses eight-column indentation and highlights every code option", async () => {
    expect(editorIndentColumns).toBe(8);
    for (const [language] of languages) {
      if (language !== "plaintext") {
        await expect(loadEditorLanguage(language)).resolves.not.toEqual([]);
      }
    }
    await expect(loadEditorLanguage("markdown")).resolves.not.toEqual([]);
    await expect(loadEditorLanguage("latex")).resolves.not.toEqual([]);
    await expect(loadEditorLanguage("unsupported")).resolves.toEqual([]);
  });
});
