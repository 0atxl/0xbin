import katex from "katex";
import { describe, expect, it } from "vitest";
import { katexRenderOptions, tokenizeMarkdown } from "./markdown-preview";

function flattenTokens(tokens: unknown[]): Array<Record<string, unknown>> {
  const result: Array<Record<string, unknown>> = [];
  for (const raw of tokens) {
    if (!raw || typeof raw !== "object") continue;
    const token = raw as Record<string, unknown>;
    result.push(token);
    if (Array.isArray(token.tokens)) {
      result.push(...flattenTokens(token.tokens));
    }
    if (Array.isArray(token.items)) {
      result.push(...flattenTokens(token.items));
    }
  }
  return result;
}

describe("markdown math and source anchors", () => {
  it("tokenizes inline and display math and computes 1-based source lines", () => {
    const tokens = tokenizeMarkdown(
      [
        "# Title",
        "",
        "Energy is $E = mc^2$.",
        "",
        "$$",
        "\\sum_{i=1}^n i",
        "$$",
        "",
        "Prices are $5 and $10 and code is `$x$`.",
      ].join("\n"),
    );

    expect(tokens[0]).toMatchObject({ type: "heading", sourceLine: 1 });
    const paragraph = tokens.find((token) => token.type === "paragraph");
    expect(paragraph?.sourceLine).toBe(3);

    const blockMath = tokens.find((token) => token.type === "blockMath");
    expect(blockMath).toMatchObject({
      type: "blockMath",
      text: "\\sum_{i=1}^n i",
      sourceLine: 5,
    });

    const all = flattenTokens(tokens);
    const inlineMaths = all.filter((token) => token.type === "inlineMath");
    expect(inlineMaths).toHaveLength(1);
    expect(inlineMaths[0].text).toBe("E = mc^2");

    const codespans = all.filter((token) => token.type === "codespan");
    expect(codespans.map((token) => token.text)).toEqual(["$x$"]);
  });

  it("blocks hostile KaTeX commands under the configured options", () => {
    const hrefOutput = katex.renderToString(
      "\\href{javascript:alert(1)}{click}",
      katexRenderOptions,
    );
    expect(hrefOutput).not.toMatch(/href=/i);
    expect(hrefOutput).not.toMatch(/<script/i);

    const imageOutput = katex.renderToString(
      "\\includegraphics{https://example.invalid/a.png}",
      katexRenderOptions,
    );
    expect(imageOutput).not.toMatch(/<img/i);

    const expandOutput = katex.renderToString(
      "\\def\\a{\\a\\a}\\a",
      katexRenderOptions,
    );
    expect(expandOutput).toBeTruthy();
    expect(expandOutput).not.toMatch(/<script/i);
  });
});
