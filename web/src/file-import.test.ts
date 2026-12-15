import { describe, expect, it } from "vitest";
import { utf8Bytes } from "./create";
import {
  extensionLanguages,
  isFileDrag,
  languageForFilename,
  readSupportedFile,
  sanitizeImportedTitle,
  supportedFileAccept,
} from "./file-import";
import { languages } from "./languages";

describe("file import", () => {
  it("maps only and all supported editor languages", () => {
    const knownLanguages = new Set<string>(languages.map(([id]) => id));
    const mappedLanguages = new Set(Object.values(extensionLanguages));

    expect(mappedLanguages.size).toBe(knownLanguages.size);
    for (const language of mappedLanguages) {
      expect(knownLanguages.has(language)).toBe(true);
    }
    for (const language of knownLanguages) {
      expect(mappedLanguages.has(language)).toBe(true);
    }
    expect(supportedFileAccept.split(",")).toEqual(
      Object.keys(extensionLanguages),
    );
  });

  it("matches supported extensions case-insensitively and rejects unsupported names", () => {
    expect(languageForFilename("main.GO")).toBe("go");
    expect(languageForFilename("README.MD")).toBe("markdown");
    expect(languageForFilename("Widget.Tsx")).toBe("typescript");
    expect(languageForFilename("paper.tex")).toBe("latex");
    expect(languageForFilename("refs.bib")).toBe("latex");
    expect(languageForFilename("notes.txt")).toBe("plaintext");
    expect(languageForFilename("doc.pdf")).toBeNull();
    expect(languageForFilename("photo.png")).toBeNull();
    expect(languageForFilename("data.json")).toBeNull();
    expect(languageForFilename("Makefile")).toBeNull();
    expect(languageForFilename(".env")).toBeNull();
    expect(languageForFilename("trailing.")).toBeNull();
  });

  it("strips control characters and truncates titles by UTF-8 bytes", () => {
    expect(sanitizeImportedTitle("  notes\n\t.md  ", 64)).toBe("notes.md");

    const truncated = sanitizeImportedTitle("世界世界世界.go", 10);
    expect(utf8Bytes(truncated)).toBeLessThanOrEqual(10);
    expect(truncated).toBe("世界世");
  });

  it("detects file drags without matching plain text drags", () => {
    expect(isFileDrag(null)).toBe(false);
    expect(
      isFileDrag({ types: ["text/plain"] } as unknown as DataTransfer),
    ).toBe(false);
    expect(
      isFileDrag({
        types: ["text/plain", "Files"],
      } as unknown as DataTransfer),
    ).toBe(true);
  });

  it("imports a valid supported UTF-8 file", async () => {
    const file = new File(["package main\n"], "hello.go", {
      type: "text/plain",
    });
    const result = await readSupportedFile(file, {
      maxBytes: 1024,
      maxTitleBytes: 64,
    });
    expect(result).toEqual({
      ok: true,
      title: "hello.go",
      language: "go",
      content: "package main\n",
      name: "hello.go",
    });
  });

  it("rejects unsupported, empty, oversized, invalid UTF-8, and NUL-byte files", async () => {
    const options = { maxBytes: 16, maxTitleBytes: 64, limitLabel: "16 B" };

    expect(
      await readSupportedFile(new File(["%PDF-1.7"], "doc.pdf"), options),
    ).toEqual({ ok: false, error: "Unsupported file type" });

    expect(await readSupportedFile(new File([], "empty.txt"), options)).toEqual(
      { ok: false, error: "File is empty" },
    );

    const oversized = {
      name: "big.txt",
      size: 17,
      arrayBuffer: async () => {
        throw new Error("should not read oversized file");
      },
    } as unknown as File;
    expect(await readSupportedFile(oversized, options)).toEqual({
      ok: false,
      error: "File exceeds the 16 B limit",
    });

    expect(
      await readSupportedFile(
        new File([new Uint8Array([0xff, 0xfe])], "bad.txt"),
        options,
      ),
    ).toEqual({ ok: false, error: "File must be valid UTF-8 text" });

    expect(
      await readSupportedFile(
        new File([new Uint8Array([0x61, 0x00, 0x62])], "binary.txt"),
        options,
      ),
    ).toEqual({ ok: false, error: "File must be valid UTF-8 text" });
  });
});
