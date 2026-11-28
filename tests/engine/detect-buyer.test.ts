import { describe, expect, it } from "vitest";
import { loadSeedBuyers, loadSeedSamples } from "@/db/seed-data";
import { detectBuyer, mentionedBuyers, type BuyerNames } from "@/engine/detect-buyer";

const seedBuyers = loadSeedBuyers();
const seedNames: BuyerNames[] = seedBuyers.map((buyer, index) => ({
  buyerId: index + 1,
  names: [buyer.name],
}));
const idOfKey = (key: string): number => seedBuyers.findIndex((buyer) => buyer.key === key) + 1;

const named = (...names: string[]): BuyerNames[] =>
  names.map((name, index) => ({ buyerId: index + 1, names: [name] }));

describe("detectBuyer", () => {
  const samples = loadSeedSamples();

  it.each(samples.filter((sample) => sample.kind !== "text").map((sample) => [sample.id, sample] as const))(
    "finds the seed buyer named in the spoken sample %s",
    (_id, sample) => {
      expect(sample.buyer).toBeTruthy();
      expect(detectBuyer(sample.transcript, seedNames)).toBe(idOfKey(sample.buyer ?? ""));
    },
  );

  it("finds no buyer in the typed list, which names none", () => {
    const typed = samples.find((sample) => sample.kind === "text");
    expect(typed).toBeDefined();
    expect(detectBuyer(typed?.transcript ?? "", seedNames)).toBeNull();
    expect(mentionedBuyers(typed?.transcript ?? "", seedNames)).toEqual([]);
  });

  it.each([
    ["raju traders, rice 2 bags", "Raja Traders"],
    ["Rajesh Traders nundi, rice 2", "Ramesh Traders"],
    ["sushil stores, sugar 5 kg", "Sunil Stores"],
    ["ananth hotel, oil 10", "Anand Hotel"],
    ["lakshmi kumar, rice 2", "Lakshmi Kumari"],
    ["raman tiffins, idli rava 30", "Ramana Tiffins"],
    ["laxmi curry point nundi, rice 2", "Lakshmi Curry Point"],
  ])("never takes %j for the different buyer %j", (text, name) => {
    expect(detectBuyer(text, named(name))).toBeNull();
    expect(mentionedBuyers(text, named(name))).toEqual([]);
  });

  it("allows only spelling folds that never change a name", () => {
    expect(detectBuyer("venkateswara tifin centre", named("Venkateswara Tiffin Centre"))).toBe(1);
    expect(detectBuyer("shubam caterers, onions 30 kg", named("Shubham Caterers"))).toBe(1);
    expect(detectBuyer("SREE LAKSHMI STORES", named("Sri Lakshmi Stores"))).toBe(1);
    // A changed letter is not folded away, so these drifts are not taken.
    expect(detectBuyer("venkateswara tiffin center", named("Venkateswara Tiffin Centre"))).toBeNull();
    expect(detectBuyer("shubam katerers", named("Shubham Caterers"))).toBeNull();
    // "sh" is not "s": these are different names.
    expect(detectBuyer("venkateshwara tiffin centre", named("Venkateswara Tiffin Centre"))).toBeNull();
    expect(detectBuyer("sarma traders, rice 2", named("Sharma Traders"))).toBeNull();
    expect(mentionedBuyers("sita, rice 2", named("Shita"))).toEqual([]);
  });

  it("does not set a saved name heard inside a longer name that starts with a common prefix", () => {
    const cases: [string, string][] = [
      ["sri lakshmi stores nundi, rice 2", "Lakshmi Stores"],
      ["new ravi hotel ki pampinchu", "Ravi Hotel"],
      ["శ్రీ లక్ష్మి కర్రీ పాయింట్ నుంచి", "లక్ష్మి కర్రీ పాయింట్"],
      ["जय दुर्गा स्टोर्स से", "दुर्गा स्टोर्स"],
    ];
    for (const [text, name] of cases) {
      expect(detectBuyer(text, named(name))).toBeNull();
      // Still offered first.
      expect(mentionedBuyers(text, named(name))).toEqual([1]);
    }
    // A saved name that has the prefix itself is set as usual.
    expect(detectBuyer("sri lakshmi stores nundi", named("Sri Lakshmi Stores", "Lakshmi Stores"))).toBe(1);
  });

  it("finds no one when only a first name shared by two buyers is heard", () => {
    const buyers = named("Lakshmi Curry Point", "Lakshmi Tiffins");
    expect(detectBuyer("Lakshmi here, send rice 2 bags", buyers)).toBeNull();
    expect(detectBuyer("this is lakshmi tiffins, rice 2 bags", buyers)).toBe(2);
  });

  it("finds no one when two different buyers are both named", () => {
    const buyers = named("Lakshmi Curry Point", "Ravi Hotel");
    expect(detectBuyer("Lakshmi Curry Point and Ravi Hotel, rice 2", buyers)).toBeNull();
    expect(mentionedBuyers("Lakshmi Curry Point and Ravi Hotel, rice 2", buyers)).toEqual([1, 2]);
  });

  it("never sets a one-word name by itself, but reports it as mentioned", () => {
    for (const name of ["Anna", "Akka", "Ganesh", "Hotel", "Basmati", "Lakshmi"]) {
      const text = `${name.toLowerCase()} order, rice 2 bags`;
      expect(detectBuyer(text, named(name))).toBeNull();
      expect(mentionedBuyers(text, named(name))).toEqual([1]);
    }
  });

  it("suggests a one-word buyer heard inside a different, unsaved multi-word name", () => {
    // "Rajesh Traders" is said; only "Ramesh Traders" and "Rajesh" are saved.
    const buyers = named("Ramesh Traders", "Rajesh");
    expect(detectBuyer("Rajesh Traders nundi, rice 2", buyers)).toBeNull();
    expect(mentionedBuyers("Rajesh Traders nundi, rice 2", buyers)).toEqual([2]);
  });

  it("prefers the longer name when a shorter buyer's name sits inside it", () => {
    const buyers = named("Lakshmi", "Lakshmi Curry Point");
    expect(detectBuyer("lakshmi curry point nundi, rice 2", buyers)).toBe(2);
    expect(mentionedBuyers("lakshmi curry point nundi, rice 2", buyers)).toEqual([2]);
    expect(detectBuyer("lakshmi here, rice 2", buyers)).toBeNull();
    expect(mentionedBuyers("lakshmi here, rice 2", buyers)).toEqual([1]);
  });

  it("picks up a buyer named in passing when it is the only multi-word name heard", () => {
    expect(detectBuyer("ravi hotel ki pampinchinattu same pampinchu", named("Ravi Hotel"))).toBe(1);
  });

  it("does not match an order that only shares an item word with a buyer's name", () => {
    const buyers = named("Sri Rice Traders", "Oil House");
    expect(detectBuyer("rice 2 bags, oil 10 packets", buyers)).toBeNull();
    expect(detectBuyer("బియ్యం 2 బస్తాలు, కర్రీ పాయింట్ కోసం", seedNames)).toBeNull();
  });

  it("needs native script to match exactly, apart from a Telugu case ending on the last word", () => {
    // One vowel sign different (లక్ష్మీ with a long ī) is not the same written name.
    expect(detectBuyer("లక్ష్మీ కర్రీ పాయింట్ నుంచి", seedNames)).toBeNull();
    const lakshmi = idOfKey("lakshmi-curry-point");
    for (const ending of ["కి", "కు", "లో", "ది"]) {
      expect(detectBuyer(`లక్ష్మి కర్రీ పాయింట్‌${ending} పంపండి`, seedNames)).toBe(lakshmi);
    }
    // Nothing looser: another ending, or an ending on a word other than the last, is not a match.
    expect(detectBuyer("లక్ష్మి కర్రీ పాయింట్‌తో మాట్లాడాను", seedNames)).toBeNull();
    expect(detectBuyer("లక్ష్మికి కర్రీ పాయింట్", seedNames)).toBeNull();
  });

  it("ignores one-word names that are too short", () => {
    expect(mentionedBuyers("ram, rice 2 bags", named("Ram"))).toEqual([]);
    expect(mentionedBuyers("ravi, rice 2 bags", named("Ravi"))).toEqual([1]);
    expect(mentionedBuyers("రవి, బియ్యం 2", named("రవి"))).toEqual([]);
    expect(mentionedBuyers("రాజేష్, బియ్యం 2", named("రాజేష్"))).toEqual([1]);
  });

  it("finds a buyer by any of their names", () => {
    const buyers: BuyerNames[] = [{ buyerId: 7, names: ["లక్ష్మి కర్రీ పాయింట్", "Lakshmi Curry Point"] }];
    expect(detectBuyer("lakshmi curry point, sugar 5 kilo", buyers)).toBe(7);
    expect(detectBuyer("", buyers)).toBeNull();
  });
});
