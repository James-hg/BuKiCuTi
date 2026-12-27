import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Sheet } from "./Sheet";

// Opening, focus, Escape and closing need a real dialog: those are checked in a
// browser.
describe("Sheet", () => {
  const html = renderToStaticMarkup(
    <Sheet
      title="Bin"
      header={<p>Facts</p>}
      footer={<p>Total</p>}
      closeLabel="Close"
      onClose={() => {}}
    >
      <p>Lots</p>
    </Sheet>,
  );

  it("is a dialog named by its title, opened only by the browser", () => {
    const labelledBy = html.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)![1];
    expect(html).toMatch(new RegExp(`<h2 id="${labelledBy}"[^>]*>Bin</h2>`));
    expect(html).not.toMatch(/<dialog[^>]*\sopen(=|\s|>)/);
  });

  it("has the header under the title, and only the children in the scroll area", () => {
    expect(html).toMatch(/<header[^>]*><h2[^>]*>Bin<\/h2><p>Facts<\/p><\/header>/);
    expect(html).toMatch(
      /<div[^>]*role="region"[^>]*aria-label="Bin contents"[^>]*tabindex="0"[^>]*><p>Lots<\/p><\/div>/,
    );
  });

  it("has the footer above the close button", () => {
    expect(html).toMatch(/<footer[^>]*><p>Total<\/p><button [^>]*>Close<\/button><\/footer>/);
  });

  it("has only the close button when nothing else is given", () => {
    const bare = renderToStaticMarkup(
      <Sheet title="Bin" closeLabel="Close door" onClose={() => {}}>
        {null}
      </Sheet>,
    );
    expect(bare).toMatch(/<footer[^>]*><button [^>]*>Close door<\/button><\/footer>/);
    expect(bare.match(/<button /g)).toHaveLength(1);
  });
});
