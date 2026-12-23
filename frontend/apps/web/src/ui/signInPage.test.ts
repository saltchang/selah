import { expect, test } from "vitest";
import { signInPageId, signInPageOf } from "./signInPage";

const documentWith = (json: string | null) => {
  const doc = document.implementation.createHTMLDocument();
  if (json !== null) {
    const script = doc.createElement("script");
    script.type = "application/json";
    script.id = signInPageId;
    script.textContent = json;
    doc.body.append(script);
  }
  return doc;
};

test("reads the sign-in page that the server prerendered", () => {
  expect(
    signInPageOf(
      documentWith(
        '{"locale":"en","signInLink":true,"passkey":true,"providers":["google"]}',
      ),
    ),
  ).toEqual({
    locale: "en",
    signInLink: true,
    passkey: true,
    providers: ["google"],
  });
});

test.each([
  ["index.html", null],
  ["broken JSON", "{"],
  [
    "an unknown locale",
    '{"locale":"fr","signInLink":true,"passkey":true,"providers":[]}',
  ],
])("finds no sign-in page in %s", (_name, json) => {
  expect(signInPageOf(documentWith(json))).toBeNull();
});
