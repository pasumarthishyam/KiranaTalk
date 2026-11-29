import { describe, expect, it } from "vitest";
import { readPage } from "@/lib/page-text";

/** A page as a streaming server sends it: a placeholder, then the content in a hidden segment. */
const STREAMED = `<!DOCTYPE html><html lang="te"><head><meta charset="utf-8"/><title>Kirana Talk</title>
<meta name="description" content="Voice orders to priced bills &amp; more"/></head>
<body><!--$?--><template id="B:0"></template><div><p role="status">Loading</p></div><!--/$-->
<script>self.x = "<div>not markup</div>"</script>
<div hidden id="S:0"><div><h1>Sai Kirana</h1><p>Say the order</p><a href="/about">About</a></div></div>
<script>$RC("B:0","S:0")</script></body></html>`;

const WHOLE = `<!DOCTYPE html><html><head><title>About Kirana Talk</title></head>
<body><div><h1>About</h1><p>Say the order.<br/>Send the bill.</p>
<a href="/">Open the app</a> <a href="https://example.com/x?a=1&amp;b=2">Source</a>
<img src="/a.png" alt="ignored"/><input hidden value="x"/><div hidden>never shown</div>
<svg><text>icon</text></svg><p>₹7,284 &#8377;1</p></div>
<script type="application/ld+json">{"@type":"SoftwareApplication","name":"Kirana Talk"}</script>
<script type="application/ld+json">{not json}</script></body></html>`;

describe("readPage", () => {
  it("sees only the placeholder of a streamed page", () => {
    const page = readPage(STREAMED);
    expect(page.hiddenSegments).toBe(1);
    expect(page.text).toEqual(["Loading"]);
    expect(page.words).toBe(1);
    expect(page.links).toEqual([]);
    expect(page.title).toBe("Kirana Talk");
    expect(page.description).toBe("Voice orders to priced bills & more");
  });

  it("reads a whole page: text, links and structured data, outside hidden elements", () => {
    const page = readPage(WHOLE);
    expect(page.hiddenSegments).toBe(0);
    expect(page.text).toEqual([
      "About",
      "Say the order.",
      "Send the bill.",
      "Open the app",
      "Source",
      "₹7,284 ₹1",
    ]);
    expect(page.links).toEqual(["/", "https://example.com/x?a=1&b=2"]);
    expect(page.structuredData).toEqual([{ "@type": "SoftwareApplication", name: "Kirana Talk" }]);
    expect(page.description).toBeNull();
  });

  it("reads `hidden` as an attribute only, not as a word inside a class list", () => {
    const html =
      '<html><head></head><body><div class="flex hidden lg:block"><p>Shown on wide screens</p></div><div hidden>gone</div><section hidden="until-found">also gone</section></body></html>';
    expect(readPage(html).text).toEqual(["Shown on wide screens"]);
  });

  it("ignores a title inside a comment", () => {
    expect(
      readPage("<html><head><!-- <title>Kirana Talk</title> --></head><body>x</body></html>").title,
    ).toBeNull();
  });

  it("does not take a title from the body", () => {
    const page = readPage("<html><head></head><body><title>Late</title><p>Hello</p></body></html>");
    expect(page.title).toBeNull();
    expect(page.text).toContain("Hello");
  });
});
