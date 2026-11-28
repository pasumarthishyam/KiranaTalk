import { describe, expect, it } from "vitest";
import { detectLanguage, localName, scriptOf, transliterateName } from "@/engine";

describe("detectLanguage", () => {
  it("goes by native script, even with English item names mixed in", () => {
    expect(detectLanguage("rice 2 బస్తాలు. oil 10 packets. కంది పప్పు 5 కిలోలు")).toBe("te");
    expect(detectLanguage("चावल दो किलो, sugar 5 kg")).toBe("hi");
    expect(detectLanguage("కంది పప్పు 5 kg, चीनी 1")).toBe("te");
  });

  it("tells Latin-letter Telugu, Hindi and English apart by their small words", () => {
    expect(detectLanguage("rice rendu kilolu, kandi pappu okati")).toBe("te");
    expect(detectLanguage("chawal do kilo aur cheeni ek kilo bhejo bhaiya")).toBe("hi");
    expect(detectLanguage("Two kg of rice and one litre oil please")).toBe("en");
  });

  it("answers null when nothing tells the language", () => {
    expect(detectLanguage("Rice 2\nBatani 6\nSugar 5 kg")).toBeNull();
    expect(detectLanguage("")).toBeNull();
    expect(detectLanguage("2 5 10")).toBeNull();
  });
});

describe("transliterateName", () => {
  it("finds the script a name is written in", () => {
    expect(scriptOf("లక్ష్మి కర్రీ పాయింట్")).toBe("telugu");
    expect(scriptOf("सोनू किराना")).toBe("devanagari");
    expect(scriptOf("Sai Kirana & General Stores")).toBe("latin");
  });

  it("writes a Telugu name in Devanagari, without the halant that ends a Telugu word", () => {
    expect(transliterateName("సాయి కిరాణా & జనరల్ స్టోర్స్", "hi")).toBe("सायि किराणा & जनरल स्टोर्स");
    expect(transliterateName("వెంకటేశ్వర టిఫిన్ సెంటర్", "hi")).toBe("वेंकटेश्वर टिफिन सेंटर");
  });

  it("writes a Hindi name in Telugu, closing a final bare consonant", () => {
    expect(transliterateName("सोनू किराना स्टोर", "te")).toBe("సోనూ కిరానా స్టోర్");
    expect(transliterateName("रमेश मित्र", "te")).toBe("రమేశ్ మిత్ర");
    expect(transliterateName("ज़ाकिर फ़ूड्स", "te")).toBe("జాకిర్ ఫూడ్స");
  });

  it("writes Telugu and Hindi names in Latin letters", () => {
    expect(transliterateName("లక్ష్మి కర్రీ పాయింట్", "en")).toBe("Lakshmi Karri Payint");
    expect(transliterateName("వెంకటేశ్వర టిఫిన్ సెంటర్", "en")).toBe("Venkateshvara Tifin Sentar");
    expect(transliterateName("राम किराना स्टोर", "en")).toBe("Ram Kirana Stor");
    expect(transliterateName("ज़ाकिर मित्र", "en")).toBe("Zakir Mitra");
  });

  it("leaves a name alone in its own script, and never rewrites Latin", () => {
    expect(transliterateName("శుభం క్యాటరర్స్", "te")).toBe("శుభం క్యాటరర్స్");
    expect(transliterateName("Ravi Hotel", "te")).toBe("Ravi Hotel");
    expect(transliterateName("Ravi Hotel", "hi")).toBe("Ravi Hotel");
    expect(transliterateName("Sri లక్ష్మి Stores 2", "en")).toBe("Sri Lakshmi Stores 2");
  });
});

describe("localName", () => {
  const names = {
    name: "లక్ష్మి కర్రీ పాయింట్",
    nameTe: "లక్ష్మి కర్రీ పాయింట్",
    nameHi: "लक्ष्मी करी पॉइंट",
    nameEn: "Lakshmi Curry Point",
  };

  it("uses the proofread name for the language when one is stored", () => {
    expect(localName(names, "hi")).toBe("लक्ष्मी करी पॉइंट");
    expect(localName(names, "en")).toBe("Lakshmi Curry Point");
    expect(localName(names, "te")).toBe("లక్ష్మి కర్రీ పాయింట్");
  });

  it("writes the typed name in the language's script when none is stored", () => {
    const typed = { name: "శుభం క్యాటరర్స్", nameTe: null, nameHi: "  ", nameEn: null };
    expect(localName(typed, "te")).toBe("శుభం క్యాటరర్స్");
    expect(localName(typed, "hi")).toBe("शुभं क्याटरर्स");
    expect(localName(typed, "en")).toBe("Shubham Kyatarars");
  });
});
