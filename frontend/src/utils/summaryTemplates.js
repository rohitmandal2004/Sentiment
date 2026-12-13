/**
 * Plain-English summary generators built strictly from real API payloads.
 * Uses simple template logic — never invents or extrapolates numbers.
 */

function formatSigned(num) {
  if (typeof num !== "number" || Number.isNaN(num)) return "0";
  const rounded = Number.isInteger(num) ? num : Number(num.toFixed(1));
  return rounded >= 0 ? `+${rounded}` : `${rounded}`;
}

function getSortedFeatureEntries(featureScores = {}) {
  return Object.entries(featureScores)
    .filter(([, score]) => typeof score === "number" && !Number.isNaN(score))
    .sort((a, b) => b[1] - a[1]);
}

/**
 * Overview Page summary (1-2 sentences).
 */
export function buildOverviewSummary(overviewData, rankings = []) {
  const apps = overviewData?.apps || [];
  if (apps.length === 0) return "";

  const ranked = rankings.length > 0 ? rankings : [...apps].sort((a, b) => b.positive_pct - a.positive_pct);
  const top = ranked[0];
  const bottom = ranked.length > 1 ? ranked[ranked.length - 1] : null;
  const topFeatures = getSortedFeatureEntries(top.feature_scores);

  const scorePart =
    typeof top.final_score === "number"
      ? `score ${formatSigned(top.final_score)}, `
      : "";
  const bestFeatPart =
    topFeatures.length > 0
      ? ` led by ${topFeatures[0][0]} (${formatSigned(topFeatures[0][1])})`
      : "";

  const firstSentence = `${top.app_name} leads ${apps.length} apps across ${overviewData.total_reviews} reviews (${scorePart}${top.positive_pct}% positive)${bestFeatPart}.`;

  if (!bottom || bottom.app_name === top.app_name) {
    return firstSentence;
  }

  const bottomFeatures = getSortedFeatureEntries(bottom.feature_scores);
  if (bottomFeatures.length > 0) {
    const worst = bottomFeatures[bottomFeatures.length - 1];
    return `${firstSentence} ${bottom.app_name} ranks lowest (${bottom.positive_pct}% positive), with ${worst[0]} scoring ${formatSigned(worst[1])}.`;
  }

  return `${firstSentence} ${bottom.app_name} trails at ${bottom.positive_pct}% positive across ${bottom.total_reviews} reviews.`;
}

/**
 * Ranking Page summary (1-2 sentences).
 */
export function buildRankingSummary(rankingData) {
  const rankings = rankingData?.rankings || [];
  if (rankings.length === 0) return "";

  const top = rankings[0];
  const topFeatures = getSortedFeatureEntries(top.feature_scores);
  const bestFeat = topFeatures[0];
  const worstOfTop = topFeatures.length > 1 ? topFeatures[topFeatures.length - 1] : null;

  let first = `${top.app_name} ranks #1 (${formatSigned(top.final_score)} across ${top.total_reviews} reviews) with ${top.positive_pct}% positive feedback`;
  if (bestFeat && worstOfTop) {
    first += `, leading on ${bestFeat[0]} (${formatSigned(bestFeat[1])}) while ${worstOfTop[0]} sits at ${formatSigned(worstOfTop[1])}.`;
  } else {
    first += ".";
  }

  if (rankings.length === 1) return first;

  const runnerUp = rankings[1];
  const bottom = rankings[rankings.length - 1];
  const gap = Number((top.final_score - runnerUp.final_score).toFixed(1));
  const gapText = gap > 0 ? `${gap} pts behind` : "tied";

  if (rankings.length === 2 || bottom.app_name === runnerUp.app_name) {
    return `${first} ${runnerUp.app_name} follows at #2 (${formatSigned(runnerUp.final_score)}, ${gapText}).`;
  }

  const second = `${runnerUp.app_name} follows at #2 (${gapText}), while ${bottom.app_name} sits at #${bottom.rank} (${formatSigned(bottom.final_score)}).`;

  return `${first} ${second}`;
}

/**
 * App Detail Page summary (1-2 sentences).
 */
export function buildAppDetailSummary(detail) {
  const summary = detail?.summary;
  if (!summary) return "";

  const mentionedFeatures = (detail.features || [])
    .filter((f) => f.mentions > 0)
    .sort((a, b) => b.score_100 - a.score_100);

  let sentence1 = `${summary.app_name} is ${summary.positive_pct}% positive across ${summary.total_reviews} reviews`;
  if (mentionedFeatures.length >= 2) {
    const best = mentionedFeatures[0];
    const worst = mentionedFeatures[mentionedFeatures.length - 1];
    sentence1 += `, leading on ${best.aspect} (${formatSigned(best.score_100)}) but scoring lowest on ${worst.aspect} (${formatSigned(worst.score_100)}).`;
  } else if (mentionedFeatures.length === 1) {
    const only = mentionedFeatures[0];
    sentence1 += `, with ${only.aspect} scoring ${formatSigned(only.score_100)} across ${only.mentions} mentions.`;
  } else {
    sentence1 += ` (${summary.negative_pct}% negative).`;
  }

  const alerts = detail.spike_alerts?.alerts || [];
  if (alerts.length > 0) {
    const latest = alerts[alerts.length - 1];
    return `${sentence1} Negative feedback spiked in ${latest.month} (${latest.negative_pct}% negative).`;
  }

  return sentence1;
}

/**
 * Compare Page summary (1-2 sentences).
 */
export function buildCompareSummary(compareData) {
  const apps = compareData?.apps || [];
  const featureOrder = compareData?.feature_order || [];
  if (apps.length < 2) return "";

  const byPositive = [...apps].sort((a, b) => b.positive_pct - a.positive_pct);
  const leader = byPositive[0];
  const runner = byPositive[1];

  // Find biggest positive feature gap favoring the leader vs another selected app
  let biggestLead = null;
  let counterPoint = null;

  featureOrder.forEach((feat) => {
    const leaderScore = leader.features?.[feat]?.score_100;
    if (typeof leaderScore !== "number") return;

    apps.forEach((other) => {
      if (other.app_name === leader.app_name) return;
      const otherScore = other.features?.[feat]?.score_100;
      if (typeof otherScore !== "number") return;

      const diff = leaderScore - otherScore;
      if (!biggestLead || diff > biggestLead.diff) {
        biggestLead = { feat, leaderScore, otherApp: other.app_name, otherScore, diff };
      }
      if (otherScore > leaderScore && (!counterPoint || otherScore - leaderScore > counterPoint.diff)) {
        counterPoint = {
          feat,
          otherApp: other.app_name,
          otherScore,
          leaderScore,
          diff: otherScore - leaderScore,
        };
      }
    });
  });

  let sentence1 = `${leader.app_name} leads in positive sentiment (${leader.positive_pct}% vs ${runner.positive_pct}% for ${runner.app_name})`;
  if (biggestLead && biggestLead.diff > 0) {
    sentence1 += `, with its widest edge on ${biggestLead.feat} (${formatSigned(biggestLead.leaderScore)} vs ${formatSigned(biggestLead.otherScore)} for ${biggestLead.otherApp}).`;
  } else {
    sentence1 += ".";
  }

  if (counterPoint) {
    return `${sentence1} However, ${counterPoint.otherApp} outperforms ${leader.app_name} on ${counterPoint.feat} (${formatSigned(counterPoint.otherScore)} vs ${formatSigned(counterPoint.leaderScore)}).`;
  }

  return `${sentence1} ${leader.app_name} leads across every tracked feature.`;
}
