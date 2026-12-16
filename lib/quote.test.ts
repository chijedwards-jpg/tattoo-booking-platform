import { quoteRequest, styleCovers, type QuoteSettings } from "./quote";
import type { AiAnalysisResult } from "./aiAnalysis";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

const settings: QuoteSettings = {
  pricing: {
    hourlyRate: 150,
    minimumPrice: 100,
    rangeSpreadPct: 0.15,
    styleMultiplierMode: "TIME",
    depositType: "FLAT",
    depositFlat: 50,
    depositPercent: null,
  },
  rules: {
    maxAutoBookDurationMins: 180,
    maxAutoBookComplexity: 6,
    minAiConfidence: 0.6,
    referenceFreedomMaxForAutoBook: 40,
    requireConsultAboveDurationMins: 360,
    requireApprovalForAll: false,
  },
  styles: [{ name: "Fine Line", multiplier: 1.2 }],
  restrictions: [{ type: "PLACEMENT", value: "face" }],
};

const simple: AiAnalysisResult = {
  detectedStyle: "Fine Line",
  estimatedHours: 2,
  complexity: 4,
  confidence: 0.9,
  colorVsBW: "black_grey",
  needsConsultation: false,
  consultationReason: null,
  notesFlagged: false,
};

{
  const q = quoteRequest(simple, { placement: "forearm", referenceFreedom: 20 }, settings);
  assert(q.routing === "GREEN_AUTO_BOOKABLE", "a simple tattoo auto-books");
  assert(q.showClientPrice, "the client sees the price");
  assert(q.estimate.adjustedHours === 2.4, "the style multiplier scales the hours in Time mode");
  assert(q.depositAmount === 50, "flat deposit");
  assert(q.reasons.length === 0, "no reasons when it auto-books");
}

{
  const q = quoteRequest(simple, { placement: "forearm", referenceFreedom: 20 }, {
    ...settings,
    rules: { ...settings.rules, requireApprovalForAll: true },
  });
  assert(q.routing === "YELLOW_ARTIST_REVIEW", "approve-every-estimate holds an auto-book for review");
  assert(!q.showClientPrice, "and the client sees no price");
  assert(q.reasons.some((r) => r.includes("wait for your OK")), "the reason says so");
}

{
  const q = quoteRequest(simple, { placement: "Face", referenceFreedom: 20 }, settings);
  assert(q.routing === "RED_CONSULTATION_REQUIRED", "a restricted placement needs a consultation");
  assert(q.reasons.some((r) => r.includes("Face")), "the reason names the placement");
}

{
  const q = quoteRequest({ ...simple, complexity: 8, confidence: 0.4 }, { placement: "arm", referenceFreedom: 70 }, settings);
  assert(q.routing === "YELLOW_ARTIST_REVIEW", "missing the auto-book bar goes to review");
  assert(q.showClientPrice, "without approve-all, the client still gets the price");
  assert(q.reasons.length === 3, "detail, sureness and interpretation each give a reason");
}

{
  const q = quoteRequest({ ...simple, estimatedHours: 8 }, { placement: "back", referenceFreedom: 0 }, settings);
  assert(q.routing === "RED_CONSULTATION_REQUIRED", "a very long piece needs a consultation");
  assert(q.reasons.length === 1 && q.reasons[0].includes("cutoff"), "one reason, the consultation cutoff");
}

{
  const q = quoteRequest({ ...simple, notesFlagged: true }, { placement: "forearm", referenceFreedom: 20 }, settings);
  assert(q.routing === "YELLOW_ARTIST_REVIEW", "notes that try to steer the estimate never auto-book");
  assert(!q.showClientPrice, "and the client sees no price until the artist looks");
  assert(q.reasons.some((r) => r.includes("notes tried")), "the reason names the notes");
}

console.log("All quote checks passed.");

// --- The artist's "I don't take" limits always apply -------------------------
{
  const withLimits: QuoteSettings = {
    ...settings,
    restrictions: [
      { type: "STYLE", value: "Realism" },
      { type: "SUBJECT_MATTER", value: "portraits" },
    ],
  };
  const fwd = { placement: "forearm", referenceFreedom: 20 };

  const micro = quoteRequest({ ...simple, detectedStyle: "Micro Realism", limitsMatched: [] }, fwd, withLimits);
  assert(micro.routing === "RED_CONSULTATION_REQUIRED", "a Realism ban also covers Micro Realism");

  const other = quoteRequest({ ...simple, detectedStyle: "Other", limitsMatched: ["Realism"] }, fwd, withLimits);
  assert(other.routing === "RED_CONSULTATION_REQUIRED", "a style read as Other is still caught when the photos match the ban");

  const portrait = quoteRequest({ ...simple, limitsMatched: ["portraits"] }, fwd, withLimits);
  assert(portrait.routing === "RED_CONSULTATION_REQUIRED", "a banned subject no longer auto-books");
  assert(portrait.reasons.some((r) => r.includes("portraits")), "the reason names the subject");

  const unchecked = quoteRequest({ ...simple, limitsMatched: null }, fwd, withLimits);
  assert(unchecked.routing === "YELLOW_ARTIST_REVIEW", "limits the read couldn't check hold the request for the artist");
  assert(!unchecked.showClientPrice, "and the client sees no price");

  const clean = quoteRequest({ ...simple, limitsMatched: [] }, fwd, withLimits);
  assert(clean.routing === "GREEN_AUTO_BOOKABLE", "a request clear of every limit still auto-books");

  assert(styleCovers("Black & Grey", "Black and Grey"), "& and 'and' match");
  assert(styleCovers("Line", "Fine Line"), "a whole word inside the style matches");
  assert(!styleCovers("Real", "Realism"), "part of a word doesn't match");
}
