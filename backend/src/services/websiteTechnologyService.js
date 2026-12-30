function classifyVerificationStatus(detected, inspectionAvailable) {
  if (!inspectionAvailable) return 'Unable to Verify';
  return detected ? detected.status : 'Not Detected';
}

function detectCmsOrBuilder(html = '', lowerHtml = '', headers = {}) {
  const metaGen = (html.match(/<meta[^>]+name\s*=\s*["']generator["'][^>]+content\s*=\s*["']([^"']{1,120})["']/i) || [])[1] || '';
  const lowerGen = metaGen.toLowerCase();
  const poweredBy = String(headers['x-powered-by'] || '').toLowerCase();

  if (lowerGen.includes('wordpress') || /wp-content\/|wp-includes\//i.test(html)) {
    return { name: metaGen || 'WordPress', status: 'Confirmed', evidence: metaGen ? `Meta generator: ${metaGen}` : 'Public wp-content/wp-includes paths' };
  }
  if (lowerHtml.includes('cdn.shopify.com') || lowerHtml.includes('shopify.shop') || headers['x-shopid']) {
    return { name: 'Shopify', status: 'Confirmed', evidence: 'Public Shopify CDN/storefront markers' };
  }
  if (lowerGen.includes('wix.com') || lowerHtml.includes('static.wixstatic.com')) {
    return { name: 'Wix', status: 'Confirmed', evidence: 'Public Wix static CDN/generator markers' };
  }
  if (lowerGen.includes('squarespace') || lowerHtml.includes('static1.squarespace.com')) {
    return { name: 'Squarespace', status: 'Confirmed', evidence: 'Public Squarespace markers' };
  }
  if (lowerGen.includes('webflow') || lowerHtml.includes('website-files.com')) {
    return { name: 'Webflow', status: 'Confirmed', evidence: 'Public Webflow generator/CDN markers' };
  }
  if (lowerGen.includes('drupal') || lowerHtml.includes('drupal-settings-json')) {
    return { name: 'Drupal', status: 'Confirmed', evidence: 'Public Drupal markers' };
  }
  if (lowerHtml.includes('/mage/') || lowerHtml.includes('magento')) {
    return { name: 'Magento', status: 'Probable', evidence: 'Public Magento frontend markers' };
  }
  if (lowerGen.includes('ghost') || poweredBy.includes('express')) {
    return lowerGen.includes('ghost')
      ? { name: 'Ghost CMS', status: 'Confirmed', evidence: `Meta generator: ${metaGen}` }
      : null;
  }
  if (metaGen) {
    return { name: metaGen, status: 'Confirmed', evidence: `Meta generator: ${metaGen}` };
  }
  return null;
}

function detectFrontendTechnologies(html = '', lowerHtml = '', inspected = false) {
  if (!inspected) {
    return [{ name: 'Unable to Verify (HTML not retrieved)', status: 'Unable to Verify' }];
  }
  const found = [];
  if (lowerHtml.includes('__next_data__') || lowerHtml.includes('/_next/static/')) {
    found.push({ name: 'Next.js', status: 'Confirmed' });
  }
  if (lowerHtml.includes('__nuxt') || lowerHtml.includes('/_nuxt/')) {
    found.push({ name: 'Nuxt.js', status: 'Confirmed' });
  }
  if (lowerHtml.includes('data-reactroot') || /id=["'](?:root|app)["']/.test(html) && /\/assets\/index-[a-z0-9_-]+\.js/i.test(html)) {
    found.push({ name: 'React / Vite SPA', status: 'Probable' });
  } else if (lowerHtml.includes('react-dom') || lowerHtml.includes('__react')) {
    found.push({ name: 'React', status: 'Probable' });
  }
  if (/ng-version\s*=\s*["'][^"']+["']/i.test(html)) {
    found.push({ name: 'Angular', status: 'Confirmed' });
  }
  if (lowerHtml.includes('data-v-') || lowerHtml.includes('vue.runtime')) {
    found.push({ name: 'Vue.js', status: 'Probable' });
  }
  if (lowerHtml.includes('tailwindcss') || /class=["'][^"']*(?:flex|grid|rounded-xl|bg-slate|text-sm)[^"']*["']/i.test(html)) {
    found.push({ name: 'Tailwind CSS', status: 'Probable' });
  } else if (lowerHtml.includes('bootstrap.min.css') || lowerHtml.includes('bootstrap.css')) {
    found.push({ name: 'Bootstrap', status: 'Confirmed' });
  }
  if (lowerHtml.includes('jquery')) {
    found.push({ name: 'jQuery', status: 'Probable' });
  }
  if (!found.length) {
    return [{ name: 'Custom HTML/CSS/JS', status: 'Not Detected' }];
  }
  return found;
}

function detectServerAndHosting({ headers = {}, dnsRecords = {}, inspected = false }) {
  const normHeaders = {};
  for (const [k, v] of Object.entries(headers || {})) {
    normHeaders[k.toLowerCase()] = String(v || '');
  }

  const cdnOrHosting = [];
  if (normHeaders['cf-ray'] || /cloudflare/i.test(normHeaders.server || '') || (dnsRecords.ns || []).some((n) => /cloudflare/i.test(n))) {
    cdnOrHosting.push({ name: 'Cloudflare', status: 'Confirmed' });
  }
  if (normHeaders['x-vercel-id'] || /vercel/i.test(normHeaders.server || '')) {
    cdnOrHosting.push({ name: 'Vercel', status: 'Confirmed' });
  }
  if (normHeaders['x-nf-request-id'] || /netlify/i.test(normHeaders.server || '')) {
    cdnOrHosting.push({ name: 'Netlify', status: 'Confirmed' });
  }
  if (normHeaders['x-amz-cf-id'] || /cloudfront/i.test(normHeaders.via || '')) {
    cdnOrHosting.push({ name: 'AWS CloudFront', status: 'Confirmed' });
  }
  if (normHeaders['x-fastly-request-id']) {
    cdnOrHosting.push({ name: 'Fastly CDN', status: 'Confirmed' });
  }
  if (normHeaders['x-github-request-id'] || /github\.com/i.test(normHeaders.server || '')) {
    cdnOrHosting.push({ name: 'GitHub Pages', status: 'Confirmed' });
  }

  const backendIndicators = [];
  if (normHeaders.server) {
    backendIndicators.push({ name: `HTTP Server: ${normHeaders.server.slice(0, 60)}`, status: 'Confirmed' });
  }
  if (normHeaders['x-powered-by']) {
    backendIndicators.push({ name: `X-Powered-By: ${normHeaders['x-powered-by'].slice(0, 60)}`, status: 'Confirmed' });
  }
  const setCookie = normHeaders['set-cookie'] || '';
  if (/PHPSESSID/i.test(setCookie)) backendIndicators.push({ name: 'PHP Session Cookie (PHPSESSID)', status: 'Probable' });
  if (/JSESSIONID/i.test(setCookie)) backendIndicators.push({ name: 'Java Servlet Session (JSESSIONID)', status: 'Probable' });
  if (/ASP\.NET_SessionId/i.test(setCookie)) backendIndicators.push({ name: 'ASP.NET Session', status: 'Probable' });

  if (!backendIndicators.length) {
    backendIndicators.push({
      name: inspected ? 'No public backend header exposed (good security hygiene)' : 'Unable to Verify (headers unavailable)',
      status: inspected ? 'Not Detected' : 'Unable to Verify',
    });
  }

  if (!cdnOrHosting.length && (dnsRecords.ns || []).length > 0) {
    cdnOrHosting.push({ name: `DNS Nameserver: ${dnsRecords.ns[0]}`, status: 'Probable' });
  }

  return {
    cdnOrReverseProxy: cdnOrHosting.length ? cdnOrHosting : [{ name: inspected ? 'None explicitly detected' : 'Unable to Verify', status: inspected ? 'Not Detected' : 'Unable to Verify' }],
    backendIndicators,
  };
}

function classifyWebsiteCategoryAndPurpose({ fullUrl, hostname, html = '', htmlAnalysis = {}, storeSignals = false }) {
  const title = htmlAnalysis.title || '';
  const metaDesc = (html.match(/<meta[^>]+name\s*=\s*["']description["'][^>]+content\s*=\s*["']([^"']{1,240})["']/i) || [])[1] || '';
  const textSample = `${hostname} ${fullUrl} ${title} ${metaDesc} ${html.replace(/<[^>]+>/g, ' ').slice(0, 3500)}`.toLowerCase();

  if (storeSignals || /\b(add to cart|checkout|shop now|shopping cart|ecommerce|storefront|order now|buy now)\b/i.test(textSample)) {
    return {
      category: 'E-Commerce / Online Store',
      purpose: 'Retail storefront or online shopping portal accepting orders or payments.',
      status: htmlAnalysis.inspected || storeSignals ? 'Probable' : 'Unable to Verify',
    };
  }
  if (/\b(online banking|mobile banking|easypaisa|jazzcash|wallet|wire transfer|iban|account balance)\b/i.test(textSample)) {
    return {
      category: 'Banking & Financial Services',
      purpose: 'Financial portal, payment service, or account-access interface.',
      status: htmlAnalysis.inspected ? 'Probable' : 'Unable to Verify',
    };
  }
  if (htmlAnalysis.hasPasswordInput || htmlAnalysis.hasLoginHeading || /\/(login|signin|auth|sso)\b/i.test(fullUrl)) {
    return {
      category: 'Authentication / Login Portal',
      purpose: 'Account sign-in, identity verification, or credential entry page.',
      status: htmlAnalysis.inspected ? 'Confirmed' : 'Probable',
    };
  }
  if (/\b(documentation|api reference|developer docs|sdk|github|changelog)\b/i.test(textSample)) {
    return {
      category: 'Developer Platform / Documentation',
      purpose: 'Technical documentation, software platform, or developer portal.',
      status: htmlAnalysis.inspected ? 'Probable' : 'Unable to Verify',
    };
  }
  if (/\b(breaking news|latest news|editorial|subscribe|journalism|blog|article)\b/i.test(textSample)) {
    return {
      category: 'News, Blog & Publishing',
      purpose: 'Informational publishing, editorial content, or articles.',
      status: htmlAnalysis.inspected ? 'Probable' : 'Unable to Verify',
    };
  }
  if (/\b(dashboard|saas|cybersecurity|analytics|cloud platform|pricing)\b/i.test(textSample)) {
    return {
      category: 'Web Application / SaaS Platform',
      purpose: 'Interactive web software platform or cloud service.',
      status: htmlAnalysis.inspected ? 'Probable' : 'Unable to Verify',
    };
  }
  if (htmlAnalysis.inspected) {
    return {
      category: 'General Informational / Corporate Website',
      purpose: title ? `Informational web page ("${title.slice(0, 80)}") without specialized transaction markers detected.` : 'General public web page.',
      status: 'Probable',
    };
  }
  return {
    category: 'Unable to Verify',
    purpose: 'Unable to verify website purpose because live HTML content could not be retrieved passively.',
    status: 'Unable to Verify',
  };
}

function buildWebsiteAssessmentSummary({
  riskScore,
  riskCategory,
  factors = [],
  brandCheck = {},
  htmlAnalysis = {},
  rdapRes = {},
  sslDetails = {},
  providerStatuses = {},
  mlPrediction = null,
}) {
  const verifiedThreatMatch = factors.some((f) => ['GSB_FLAGGED', 'URLHAUS_MALWARE', 'VIRUSTOTAL_DETECTIONS'].includes(f.code));

  let securityVerdict = 'Inconclusive';
  if (verifiedThreatMatch) {
    securityVerdict = 'Known Malicious Website';
  } else if (riskCategory === 'High risk') {
    securityVerdict = 'High Risk';
  } else if (riskCategory === 'Suspicious') {
    securityVerdict = 'Suspicious Website';
  } else if (riskCategory === 'Moderate risk') {
    securityVerdict = 'Moderate Risk';
  } else if (riskCategory === 'Low observed risk') {
    securityVerdict = 'Low Observed Risk';
  }

  const triggeredTitles = factors.filter((f) => (f.weight || 0) > 0).map((f) => f.title);
  const plainEnglishExplanation =
    securityVerdict === 'Known Malicious Website'
      ? `Verified threat intelligence feeds flagged this website (${triggeredTitles.slice(0, 3).join('; ')}), producing a ${riskScore}/100 score.`
      : securityVerdict === 'High Risk' || securityVerdict === 'Suspicious Website'
        ? `Multiple high-confidence risk indicators triggered (${triggeredTitles.slice(0, 3).join('; ') || 'structural anomalies'}), resulting in ${riskScore}/100 (${securityVerdict}).`
        : securityVerdict === 'Moderate Risk'
          ? `Some cautionary signals were detected (${triggeredTitles.slice(0, 2).join('; ') || 'moderate structural checks'}), producing a ${riskScore}/100 score.`
          : `Automated passive checks observed minimal risk indicators (${riskScore ?? 'N/A'}/100). A low score does not prove the site is legitimate or trustworthy.`;

  const potentialHarms = [];
  if (brandCheck?.impersonatedBrand || htmlAnalysis?.clonedBrandAssets?.length) {
    potentialHarms.push('Brand impersonation may deceive visitors into trusting a lookalike domain.');
  }
  if (htmlAnalysis?.hasPasswordInput || htmlAnalysis?.externalFormPost) {
    potentialHarms.push('Submitted passwords, OTPs, or login credentials could be harvested by unauthorized third parties.');
  }
  if (factors.some((f) => ['NO_HTTPS', 'SSL_EXPIRED', 'SSL_UNTRUSTED', 'MIXED_CONTENT'].includes(f.code))) {
    potentialHarms.push('Unencrypted or untrusted TLS transport can expose traffic to interception or tampering.');
  }
  if (factors.some((f) => ['UNPROTECTED_PAYMENT_ONLY', 'UNREALISTIC_STORE_DISCOUNT'].includes(f.code))) {
    potentialHarms.push('Advance or irreversible payment methods carry financial loss risk without buyer protection.');
  }
  if (!potentialHarms.length) {
    potentialHarms.push(
      riskScore !== null && riskScore >= 46
        ? 'Interacting with flagged destinations may expose credentials, personal data, or funds.'
        : 'Even low-risk websites can still host unverified claims or recently compromised pages not yet listed in public feeds.'
    );
  }

  const mlProbText =
    mlPrediction && typeof mlPrediction.probability_malicious === 'number'
      ? `ML phishing probability is ${(mlPrediction.probability_malicious * 100).toFixed(1)}% (${mlPrediction.label}).`
      : 'ML URL classifier status unavailable.';

  const domainAgeNote =
    rdapRes?.status === 'ok' && rdapRes?.data?.ageDays !== null && rdapRes?.data?.ageDays !== undefined
      ? `Domain age: ${rdapRes.data.ageDays} days.`
      : 'Domain age unavailable via RDAP.';

  const sslNote = sslDetails?.available
    ? `TLS certificate ${sslDetails.authorized && !sslDetails.expired ? 'valid/trusted' : 'untrusted or expired'} (${sslDetails.issuer || 'Unknown issuer'}).`
    : 'TLS inspection unavailable.';

  const finalConclusion = `${securityVerdict} (${riskScore ?? 'Inconclusive'}/100): ${plainEnglishExplanation} ${domainAgeNote} ${sslNote} ${mlProbText}`.trim();

  return {
    verdict: securityVerdict,
    scoreExplanation: plainEnglishExplanation,
    potentialHarms: potentialHarms.join(' '),
    conclusion: finalConclusion,
    securityVerdict,
    plainEnglishExplanation,
    finalConclusion,
    providerStatusesSummary: providerStatuses,
  };
}

function inspectWebsiteProfile({
  fullUrl,
  finalUrl,
  hostname,
  headers = {},
  body = '',
  dnsRecords = {},
  sslDetails = null,
  rdapRes = {},
  htmlAnalysis = {},
  storeSignals = false,
}) {
  const inspected = Boolean(htmlAnalysis?.inspected);
  const html = String(body || '');
  const lowerHtml = html.toLowerCase();

  const catInfo = classifyWebsiteCategoryAndPurpose({
    fullUrl: finalUrl || fullUrl,
    hostname,
    html,
    htmlAnalysis,
    storeSignals,
  });
  const cms = detectCmsOrBuilder(html, lowerHtml, headers);
  const frontendTech = detectFrontendTechnologies(html, lowerHtml, inspected);
  const infra = detectServerAndHosting({ headers, dnsRecords, inspected });

  const normalizeItems = (items = []) => {
    const valid = items.filter((x) => x && x.status !== 'Not Detected' && x.status !== 'Unable to Verify');
    return {
      detected: valid.map((x) => x.name),
      status: valid[0]?.status || items[0]?.status || (inspected ? 'Not Detected' : 'Unable to Verify'),
    };
  };

  return {
    submittedUrl: fullUrl,
    finalDestinationUrl: finalUrl || fullUrl,
    websiteCategory: { value: catInfo.category, status: catInfo.status },
    apparentPurpose: { status: catInfo.status, summary: catInfo.purpose },
    cmsOrBuilder: cms
      ? { detected: [cms.name], status: cms.status, evidence: cms.evidence }
      : { detected: [], status: classifyVerificationStatus(null, inspected) },
    frontendTech: normalizeItems(frontendTech),
    backendIndicators: normalizeItems(infra.backendIndicators),
    cdnAndHosting: normalizeItems(infra.cdnOrReverseProxy),
    domainAgeDays: rdapRes?.data?.ageDays ?? null,
    registrar: rdapRes?.data?.registrar || null,
    sslIssuer: sslDetails?.issuer || null,
    sslValid: sslDetails?.available ? Boolean(sslDetails.authorized && !sslDetails.expired) : null,
  };
}

module.exports = {
  inspectWebsiteProfile,
  buildWebsiteAssessmentSummary,
};
