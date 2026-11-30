function categorizeRiskScore(score, inconclusive = false) {
  if (inconclusive || score === null || score === undefined) {
    return 'Inconclusive';
  }
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  if (clamped <= 20) return 'Low observed risk';
  if (clamped <= 45) return 'Moderate risk';
  if (clamped <= 70) return 'Suspicious';
  return 'High risk';
}

function buildExplainableReport({
  factors = [],
  baseScore = 0,
  inconclusive = false,
  detectionMethods = [],
  dataSources = [],
  modelVersion = null,
  confidence = null,
  limitations = [],
  recommendedActions = [],
  providerStatuses = {},
  rawDetails = {},
}) {
  const positiveWeights = factors.reduce((acc, f) => acc + (Number(f.weight) || 0), 0);
  const rawScore = inconclusive ? null : Math.max(0, Math.min(100, Math.round(baseScore + positiveWeights)));
  const riskCategory = categorizeRiskScore(rawScore, inconclusive);

  const defaultLimitations = [
    'Passive automated analysis cannot guarantee absolute safety or legal authenticity.',
    'Missing evidence or unavailable external threat feeds are never treated as proof of safety.',
  ];

  const mergedLimitations = Array.from(new Set([...limitations, ...defaultLimitations]));

  const defaultActions =
    riskCategory === 'High risk' || riskCategory === 'Suspicious'
      ? [
          'Do not enter credentials, payment details, or personal information.',
          'Verify the entity independently through official channels or registries.',
          'Report confirmed fraudulent activity to the community database.',
        ]
      : riskCategory === 'Inconclusive'
        ? [
            'Provide additional verifiable details or retry when external providers are available.',
            'Exercise caution until independent verification succeeds.',
          ]
        : [
            'Continue standard security hygiene and verify destination domains before transactions.',
          ];

  return {
    overallRiskScore: rawScore,
    riskCategory,
    confidence: confidence !== null ? Number(Math.max(0, Math.min(1, confidence)).toFixed(3)) : null,
    detectionMethods: Array.from(new Set(detectionMethods)),
    dataSources: Array.from(new Set(dataSources)),
    modelVersion,
    riskFactors: factors,
    limitations: mergedLimitations,
    recommendedActions: recommendedActions.length ? Array.from(new Set(recommendedActions)) : defaultActions,
    providerStatuses,
    rawDetails,
  };
}

module.exports = {
  categorizeRiskScore,
  buildExplainableReport,
};
