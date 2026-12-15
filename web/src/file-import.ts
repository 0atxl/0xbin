import { utf8Bytes } from "./create";

export const extensionLanguages: Readonly<Record<string, string>> = {
  ".txt": "plaintext",
  ".log": "plaintext",
  ".md": "markdown",
  ".markdown": "markdown",
  ".js": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".jsx": "javascript",
  ".ts": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
  ".tsx": "typescript",
  ".html": "html",
  ".htm": "html",
  ".py": "python",
  ".go": "go",
  ".c": "c",
  ".h": "c",
  ".cpp": "cpp",
  ".cc": "cpp",
  ".cxx": "cpp",
  ".hpp": "cpp",
  ".hh": "cpp",
  ".hxx": "cpp",
  ".java": "java",
  ".rs": "rust",
  ".tex": "latex",
  ".latex": "latex",
  ".bib": "latex",
};

export const supportedFileAccept = Object.keys(extensionLanguages).join(",");

export type FileImportResult =
  | {
      ok: true;
      title: string;
      language: string;
      content: string;
      name: string;
    }
  | {
      ok: false;
      error: string;
    };

export function languageForFilename(filename: string): string | null {
  const lastDot = filename.lastIndexOf(".");
  if (lastDot <= 0 || lastDot >= filename.length - 1) {
    return null;
  }
  const extension = filename.slice(lastDot).toLowerCase();
  return extensionLanguages[extension] ?? null;
}

export function sanitizeImportedTitle(
  filename: string,
  maxBytes: number,
): string {
  const cleaned = filename.replace(/\p{Cc}/gu, "").trim();
  let result = "";
  for (const ch of cleaned) {
    if (utf8Bytes(result + ch) > maxBytes) {
      break;
    }
    result += ch;
  }
  return result.trim();
}

export function isFileDrag(dataTransfer: DataTransfer | null): boolean {
  return Boolean(
    dataTransfer && Array.from(dataTransfer.types).includes("Files"),
  );
}

export async function readSupportedFile(
  file: File,
  options: { maxBytes: number; maxTitleBytes: number; limitLabel?: string },
): Promise<FileImportResult> {
  const language = languageForFilename(file.name);
  if (!language) {
    return { ok: false, error: "Unsupported file type" };
  }
  if (file.size === 0) {
    return { ok: false, error: "File is empty" };
  }
  const limitLabel = options.limitLabel ?? formatByteLimit(options.maxBytes);
  if (file.size > options.maxBytes) {
    return { ok: false, error: `File exceeds the ${limitLabel} limit` };
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    return { ok: false, error: "Could not read file" };
  }

  let content: string;
  try {
    content = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return { ok: false, error: "File must be valid UTF-8 text" };
  }

  if (content.includes("\0")) {
    return { ok: false, error: "File must be valid UTF-8 text" };
  }
  if (content.length === 0) {
    return { ok: false, error: "File is empty" };
  }
  if (utf8Bytes(content) > options.maxBytes) {
    return { ok: false, error: `File exceeds the ${limitLabel} limit` };
  }

  return {
    ok: true,
    title: sanitizeImportedTitle(file.name, options.maxTitleBytes),
    language,
    content,
    name: file.name,
  };
}

function formatByteLimit(bytes: number): string {
  if (bytes >= 1 << 20) {
    const mebibytes = bytes / (1 << 20);
    return `${Number.isInteger(mebibytes) ? mebibytes : mebibytes.toFixed(1)} MiB`;
  }
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KiB`;
}
