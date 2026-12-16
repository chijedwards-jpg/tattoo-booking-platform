/**
 * Turns an image analysis into the quote a client gets: the price range,
 * where the request goes (auto-book, artist review, consultation) and the
 * deposit. Shared by a real client request (/api/submissions) and the
 * artist's "Try an estimate" page, so the artist sees exactly what a
 * client would.
 *
 * Pure logic, no DB imports, same as pricingEngine.ts.
 */

import {
  calculateDeposit,
  calculateEstimate,
  decideRouting,
  type DepositConfigInput,
  type PriceEstimate,
  type RoutingDecision,
  type StyleConfig,
  type StyleMultiplierMode,
} from "./pricingEngine";
import type { AiAnalysisResult } from "./aiAnalysis";

export interface QuoteSettings {
  pricing: DepositConfigInput & {
    hourlyRate: number;
    minimumPrice: number;
    rangeSpreadPct: number;
    styleMultiplierMode: StyleMultiplierMode;
  };
  rules: {
    maxAutoBookDurationMins: number;
    maxAutoBookComplexity: number;
    minAiConfidence: number;
    referenceFreedomMaxForAutoBook: number;
    requireConsultAboveDurationMins: number;
    requireApprovalForAll: boolean;
  };
  styles: StyleConfig[];
  restrictions: { type: string; value: string }[];
}

export interface QuoteRequest {
  placement: string;
  referenceFreedom: number; // 0-100
}

export interface Quote {
  estimate: PriceEstimate;
  routing: RoutingDecision;
  /** False when the artist approves every estimate and this one waits for them. */
  showClientPrice: boolean;
  depositAmount: number;
  /** Plain-language reasons the request didn't auto-book, for the artist. */
  reasons: string[];
}

export function quoteRequest(ai: AiAnalysisResult, request: QuoteRequest, settings: QuoteSettings): Quote {
  const { pricing, rules } = settings;
  const estimate = calculateEstimate(
    ai,
    { hourlyRate: pricing.hourlyRate, minimumPrice: pricing.minimumPrice, rangeSpreadPct: pricing.rangeSpreadPct },
    settings.styles,
    pricing.styleMultiplierMode
  );

  const placementRestricted = settings.restrictions.some(
    (r) => r.type === "PLACEMENT" && sameLimit(r.value, request.placement)
  );
  // Style and subject limits: the photo read checks the design against the
  // artist's own words, and a style limit also catches the detected style by
  // name ("Realism" also covers "Micro Realism").
  const matched = new Set((ai.limitsMatched ?? []).map(normalizeLimit));
  const imageLimits = settings.restrictions.filter((r) => r.type !== "PLACEMENT");
  const hitStyles = imageLimits.filter(
    (r) => r.type === "STYLE" && (styleCovers(r.value, ai.detectedStyle) || matched.has(normalizeLimit(r.value)))
  );
  const hitSubjects = imageLimits.filter((r) => r.type !== "STYLE" && matched.has(normalizeLimit(r.value)));
  const styleRestricted = hitStyles.length > 0;
  const subjectMatterRestricted = hitSubjects.length > 0;
  // Limits the read couldn't answer for can't be trusted to auto-book.
  const limitsUnchecked = imageLimits.length > 0 && ai.limitsMatched == null;

  const autoRouting = decideRouting(
    {
      estimatedHours: estimate.adjustedHours,
      complexity: ai.complexity,
      aiConfidence: ai.confidence,
      referenceFreedom: request.referenceFreedom,
      placementRestricted,
      styleRestricted,
      subjectMatterRestricted,
      commentNeedsConsultation: ai.needsConsultation,
    },
    rules
  );

  // The artist's "approve every estimate" setting: a request that would
  // auto-book waits for their OK instead, and the client sees no price
  // until they give it.
  //
  // Notes that try to steer the estimate (or talk to the estimator) can't
  // move the price, which comes from the photos alone, but they also never
  // book on their own: the artist looks first, and the client sees no price
  // until then.
  const approvalForAll = rules.requireApprovalForAll;
  const holdForArtist = approvalForAll || ai.notesFlagged || limitsUnchecked;
  const routing: RoutingDecision =
    holdForArtist && autoRouting === "GREEN_AUTO_BOOKABLE" ? "YELLOW_ARTIST_REVIEW" : autoRouting;
  const showClientPrice = !(holdForArtist && routing === "YELLOW_ARTIST_REVIEW");

  const reasons: string[] = [];
  const mins = estimate.adjustedHours * 60;
  const hrs = (m: number) => `${Math.round((m / 60) * 10) / 10} hours`;
  if (placementRestricted) reasons.push(`You don't take ${request.placement} placements.`);
  if (styleRestricted) reasons.push(`You don't take ${hitStyles.map((r) => r.value).join(", ")} tattoos.`);
  if (subjectMatterRestricted) reasons.push(`It looks like something you don't take: ${hitSubjects.map((r) => r.value).join(", ")}.`);
  if (ai.needsConsultation) {
    reasons.push(ai.consultationReason ? `The notes call for a talk first: ${ai.consultationReason}` : "The notes call for a talk first.");
  }
  if (mins > rules.requireConsultAboveDurationMins) {
    reasons.push(`It's longer than ${hrs(rules.requireConsultAboveDurationMins)}, your cutoff for a consultation.`);
  } else if (mins > rules.maxAutoBookDurationMins) {
    reasons.push(`It's longer than ${hrs(rules.maxAutoBookDurationMins)}, the longest you let clients book on their own.`);
  }
  if (ai.complexity > rules.maxAutoBookComplexity) {
    reasons.push(`Detail level ${ai.complexity} of 10 is above your auto-book limit of ${rules.maxAutoBookComplexity}.`);
  }
  if (ai.confidence < rules.minAiConfidence) {
    reasons.push(
      `The read was ${Math.round(ai.confidence * 100)}% sure, under the ${Math.round(rules.minAiConfidence * 100)}% you require.`
    );
  }
  if (request.referenceFreedom > rules.referenceFreedomMaxForAutoBook) {
    reasons.push(
      `The client asked for ${request.referenceFreedom}% artist's interpretation, over your ${rules.referenceFreedomMaxForAutoBook}% auto-book limit.`
    );
  }
  if (ai.notesFlagged) {
    reasons.push("The client's notes tried to set the price or give the estimator instructions, so it waits for your OK.");
  }
  if (limitsUnchecked && autoRouting === "GREEN_AUTO_BOOKABLE") {
    reasons.push("The photos couldn't be checked against your list of tattoos you don't take, so it waits for your OK.");
  }
  if (approvalForAll && autoRouting === "GREEN_AUTO_BOOKABLE") {
    reasons.push("You've set every estimate to wait for your OK.");
  }

  return {
    estimate,
    routing,
    showClientPrice,
    depositAmount: calculateDeposit(pricing, estimate.priceLow),
    reasons,
  };
}

/** Lowercase words only, with "&" read as "and", so "Black & Grey" matches "black and grey". */
export function normalizeLimit(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function sameLimit(a: string, b: string): boolean {
  return normalizeLimit(a) === normalizeLimit(b);
}

/** A banned style covers the detected style when its words appear in it as whole words. */
export function styleCovers(limit: string, detectedStyle: string): boolean {
  const l = normalizeLimit(limit);
  const d = normalizeLimit(detectedStyle);
  if (!l || !d) return false;
  return ` ${d} `.includes(` ${l} `);
}
