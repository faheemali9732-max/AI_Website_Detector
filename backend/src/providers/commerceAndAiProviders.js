const config = require('../config/env');
const { ProductCatalogCache } = require('../models');
const { executeProviderRequest, unavailableProvider } = require('./baseProvider');
const { isSmtpConfigured, isTwilioConfigured } = require('./communicationProviders');

const PUBLIC_HEADERS = {
  'User-Agent': 'AIWebsiteDetector/1.0 (+https://localhost)',
  Accept: 'application/json',
};

function expandUpcEToA(upce) {
  const digits = String(upce || '').replace(/\D/g, '');
  if (digits.length !== 8 || !['0', '1'].includes(digits[0])) return null;
  const [ns, d1, d2, d3, d4, d5, d6, check] = digits;
  let mfg = '';
  let item = '';
  if (['0', '1', '2'].includes(d6)) {
    mfg = `${d1}${d2}${d6}00`;
    item = `00${d3}${d4}${d5}`;
  } else if (d6 === '3') {
    mfg = `${d1}${d2}${d3}00`;
    item = `000${d4}${d5}`;
  } else if (d6 === '4') {
    mfg = `${d1}${d2}${d3}${d4}0`;
    item = `0000${d5}`;
  } else {
    mfg = `${d1}${d2}${d3}${d4}${d5}`;
    item = `0000${d6}`;
  }
  return `${ns}${mfg}${item}${check}`;
}

function normalizeOpenFactsProduct(provider, raw, code) {
  const p = raw?.product;
  if (!p) return null;
  const title = p.product_name || p.product_name_en || p.generic_name || null;
  const brand = p.brands || null;
  if (!title && !brand) return null;
  const specs = {};
  if (p.quantity) specs.quantity = p.quantity;
  if (p.packaging) specs.packaging = p.packaging;
  if (p.nutriscore_grade) specs.nutriscoreGrade = String(p.nutriscore_grade).toUpperCase();
  if (p.stores) specs.listedStores = p.stores;

  const allergens = Array.isArray(p.allergens_tags)
    ? p.allergens_tags.map((a) => String(a).replace(/^[a-z]{2}:/, '').replace(/-/g, ' ')).filter(Boolean).slice(0, 12)
    : [];

  const nutriments = p.nutriments || null;
  const nutritionalInfo = nutriments
    ? {
        energyKcal100g: nutriments['energy-kcal_100g'] ?? null,
        fat100g: nutriments.fat_100g ?? null,
        sugars100g: nutriments.sugars_100g ?? null,
        proteins100g: nutriments.proteins_100g ?? null,
        salt100g: nutriments.salt_100g ?? null,
        nutriscoreGrade: p.nutriscore_grade ? String(p.nutriscore_grade).toUpperCase() : null,
        novaGroup: p.nova_group ?? null,
      }
    : null;

  const referenceImages = {
    front: p.image_front_url || p.image_url || null,
    ingredients: p.image_ingredients_url || null,
    nutrition: p.image_nutrition_url || null,
    packaging: p.image_packaging_url || null,
  };

  return {
    found: true,
    matchedProvider: provider,
    title,
    productName: title,
    brand,
    brandName: brand,
    manufacturerName: p.manufacturer || brand || null,
    category: p.categories || null,
    productCategory: p.categories ? p.categories.split(',')[0].trim() : null,
    modelNumber: null,
    description: p.generic_name || p.ingredients_text_en || p.ingredients_text || null,
    ingredients: p.ingredients_text_en || p.ingredients_text || null,
    allergens,
    nutritionalInfo,
    materials: p.packaging || null,
    storageInstructions: p.conservation_conditions || null,
    usageInstructions: p.preparation || null,
    barcode: code,
    gtin: code.length >= 13 ? code : null,
    upc: code.length === 12 ? code : null,
    ean: code.length === 13 || code.length === 8 ? code : null,
    imageUrl: referenceImages.front,
    referenceImages,
    packageQuantity: p.quantity || null,
    specifications: specs,
    countryOfManufacture: p.manufacturing_places || null,
    countries: p.countries || null,
    officialWebsite: p.link && /^https?:\/\//i.test(p.link) ? p.link : null,
    stores: p.stores ? p.stores.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 6) : [],
    pricing: null,
  };
}

function normalizeUpcItemDbProduct(raw, code) {
  const item = Array.isArray(raw?.items) ? raw.items[0] : null;
  if (!item || (!item.title && !item.brand)) return null;
  const specs = {};
  if (item.dimension) specs.dimension = item.dimension;
  if (item.weight) specs.weight = item.weight;
  if (item.size) specs.size = item.size;
  if (item.color) specs.color = item.color;

  const offers = Array.isArray(item.offers)
    ? item.offers.slice(0, 6).map((o) => ({
        merchant: o.merchant || 'Retailer',
        price: typeof o.price === 'number' ? o.price : Number(o.price) || null,
        currency: o.currency || 'USD',
        link: o.link || null,
      }))
    : [];

  const validLow = typeof item.lowest_recorded_price === 'number' && item.lowest_recorded_price > 0 ? item.lowest_recorded_price : null;
  const validHigh = typeof item.highest_recorded_price === 'number' && item.highest_recorded_price > 0 ? item.highest_recorded_price : null;

  return {
    found: true,
    matchedProvider: 'upcitemdb_public',
    title: item.title || null,
    productName: item.title || null,
    brand: item.brand || null,
    brandName: item.brand || null,
    manufacturerName: item.brand || null,
    category: item.category || null,
    productCategory: item.category || null,
    modelNumber: item.model || item.mpn || null,
    description: item.description || null,
    barcode: code,
    gtin: item.ean || item.upc || code,
    upc: item.upc || (code.length === 12 ? code : null),
    ean: item.ean || (code.length === 13 ? code : null),
    imageUrl: Array.isArray(item.images) && item.images[0] ? item.images[0] : null,
    packageQuantity: item.size || item.weight || null,
    specifications: specs,
    countryOfManufacture: null,
    countries: null,
    officialWebsite: null,
    stores: offers.map((o) => o.merchant).filter(Boolean),
    pricing:
      validLow !== null || offers.length > 0
        ? {
            currency: offers[0]?.currency || 'USD',
            observedLowest: validLow,
            observedHighest: validHigh,
            offers: offers.filter((o) => o.price !== null),
            priceTimestamp: new Date().toISOString(),
            scope: 'International reference records (UPCitemdb)',
          }
        : null,
  };
}

async function lookupBarcode(barcode, userId = null, options = {}) {
  const digits = String(barcode || '').replace(/\D/g, '') || String(barcode || '').trim();
  const expanded = expandUpcEToA(digits);
  const candidateCodes = expanded && expanded !== digits ? [digits, expanded] : [digits];
  const sourcesTried = [];

  // 1. Check MongoDB ProductCatalogCache unless bypassed
  if (!options.bypassCache && ProductCatalogCache?.db?.readyState === 1) {
    try {
      const cached = await ProductCatalogCache.findOne({ code: { $in: candidateCodes } }).lean();
      if (cached && cached.expiresAt && new Date(cached.expiresAt) > new Date()) {
        return {
          provider: cached.matchedProvider || 'mongodb_product_cache',
          available: true,
          status: cached.found ? 'ok' : 'unavailable',
          cached: true,
          data: {
            found: Boolean(cached.found),
            matchedProvider: cached.matchedProvider,
            title: cached.productName,
            productName: cached.productName,
            brand: cached.brandName,
            brandName: cached.brandName,
            manufacturerName: cached.manufacturerName,
            category: cached.productCategory,
            productCategory: cached.productCategory,
            modelNumber: cached.modelNumber,
            description: cached.description,
            barcode: cached.code,
            imageUrl: cached.imageUrl,
            referenceImages: cached.referenceImages || {},
            ingredients: cached.ingredients || null,
            allergens: cached.allergens || [],
            nutritionalInfo: cached.nutritionalInfo || null,
            materials: cached.materials || null,
            storageInstructions: cached.storageInstructions || null,
            usageInstructions: cached.usageInstructions || null,
            packageQuantity: cached.packageQuantity,
            specifications: cached.specifications || {},
            countryOfManufacture: cached.countryOfManufacture,
            officialWebsite: cached.officialWebsite,
            publicAddress: cached.publicAddress,
            pricing: cached.pricing,
            sourcesTried: [{ provider: 'mongodb_product_cache', status: cached.found ? 'ok' : 'not_found' }, ...(cached.sourcesTried || [])],
          },
          reason: cached.found ? null : 'Product not found in cached barcode registries.',
          checkedAt: cached.updatedAt || new Date().toISOString(),
        };
      }
    } catch {
      // Ignore cache read error if test mock lacks collection
    }
  }

  // 2. Configured commercial Barcode Lookup API
  const apiKey = config.providers.barcodeLookupApiKey;
  if (apiKey && !config.isTest) {
    const res = await executeProviderRequest({
      provider: 'barcode_lookup',
      endpoint: `https://api.barcodelookup.com/v3/products?barcode=${encodeURIComponent(digits)}&key=${encodeURIComponent(apiKey)}`,
      timeoutMs: 4500,
      retries: 0,
      cacheKey: `barcode:${digits}`,
      userId,
    });
    const p = Array.isArray(res.data?.products) ? res.data.products[0] : null;
    sourcesTried.push({ provider: 'barcode_lookup', status: p ? 'ok' : res.status });
    if (res.status === 'ok' && p) {
      const normalized = {
        found: true,
        matchedProvider: 'barcode_lookup',
        title: p.title || p.product_name || null,
        productName: p.title || p.product_name || null,
        brand: p.brand || p.manufacturer || null,
        brandName: p.brand || p.manufacturer || null,
        manufacturerName: p.manufacturer || p.brand || null,
        category: p.category || null,
        productCategory: p.category || null,
        modelNumber: p.model || p.mpn || null,
        description: p.description || null,
        barcode: digits,
        gtin: p.barcode_number || digits,
        imageUrl: Array.isArray(p.images) ? p.images[0] : null,
        packageQuantity: p.size || p.weight || null,
        specifications: { model: p.model || null, mpn: p.mpn || null, color: p.color || null },
        countryOfManufacture: null,
        officialWebsite: null,
        stores: (p.stores || []).slice(0, 6).map((s) => s.name || s).filter(Boolean),
        pricing: null,
        sourcesTried,
      };
      return { ...res, data: normalized };
    }
  } else {
    sourcesTried.push({
      provider: 'barcode_lookup',
      status: config.isTest ? 'skipped_test_mode' : 'unconfigured',
      reason: config.isTest ? 'Skipped in offline test mode' : 'BARCODE_LOOKUP_API_KEY not configured',
    });
  }

  if (config.isTest) {
    return {
      ...unavailableProvider('barcode_lookup', 'External barcode database skipped in offline test mode.'),
      data: { found: false, sourcesTried },
    };
  }

  // 3. Free public product registries (OpenFoodFacts -> UPCitemdb public trial -> OpenBeautyFacts -> OpenProductsFacts)
  const publicLookupDefs = [
    {
      provider: 'open_food_facts',
      buildUrl: (c) => `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(c)}.json`,
      parse: (raw, c) => normalizeOpenFactsProduct('open_food_facts', raw, c),
    },
    {
      provider: 'upcitemdb_public',
      buildUrl: (c) => `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(c)}`,
      parse: (raw, c) => normalizeUpcItemDbProduct(raw, c),
    },
    {
      provider: 'open_beauty_facts',
      buildUrl: (c) => `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(c)}.json`,
      parse: (raw, c) => normalizeOpenFactsProduct('open_beauty_facts', raw, c),
    },
    {
      provider: 'open_products_facts',
      buildUrl: (c) => `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(c)}.json`,
      parse: (raw, c) => normalizeOpenFactsProduct('open_products_facts', raw, c),
    },
  ];

  let matchedProduct = null;
  for (const codeCandidate of candidateCodes) {
    if (!/^\d{8,14}$/.test(codeCandidate)) continue;
    for (const def of publicLookupDefs) {
      const provRes = await executeProviderRequest({
        provider: def.provider,
        endpoint: def.buildUrl(codeCandidate),
        headers: PUBLIC_HEADERS,
        timeoutMs: 4000,
        retries: 0,
        cacheKey: `${def.provider}:${codeCandidate}`,
        userId,
      });

      const parsed = provRes.status === 'ok' ? def.parse(provRes.data, codeCandidate) : null;
      sourcesTried.push({
        provider: def.provider,
        codeQueried: codeCandidate,
        status: parsed ? 'ok' : provRes.status === 'ok' ? 'not_found' : provRes.status,
      });

      if (parsed) {
        matchedProduct = parsed;
        break;
      }
    }
    if (matchedProduct) break;
  }

  // Enrich USD pricing with live/cached PKR conversion when available
  if (matchedProduct?.pricing?.currency === 'USD' && matchedProduct.pricing.observedLowest) {
    try {
      const fx = await fetchExchangeRates('USD', userId);
      const pkrRate = fx?.status === 'ok' ? Number(fx.data?.rates?.PKR) : null;
      if (pkrRate && !Number.isNaN(pkrRate)) {
        matchedProduct.pricing = {
          ...matchedProduct.pricing,
          pkrRate,
          observedLowestPkr: Math.round(matchedProduct.pricing.observedLowest * pkrRate),
          observedHighestPkr: matchedProduct.pricing.observedHighest
            ? Math.round(matchedProduct.pricing.observedHighest * pkrRate)
            : null,
          fxUpdatedAt: fx.data?.updatedAt || new Date().toISOString(),
          fxSource: 'open.er-api.com (converted from USD)',
        };
      }
    } catch {
      // Non-fatal FX failure
    }
  }

  // Persist result in MongoDB ProductCatalogCache
  if (ProductCatalogCache?.db?.readyState === 1) {
    try {
      const ttlMs = matchedProduct ? 24 * 60 * 60 * 1000 : 15 * 60 * 1000;
      await ProductCatalogCache.findOneAndUpdate(
        { code: digits },
        {
          code: digits,
          found: Boolean(matchedProduct),
          matchedProvider: matchedProduct?.matchedProvider || null,
          productName: matchedProduct?.productName || null,
          brandName: matchedProduct?.brandName || null,
          manufacturerName: matchedProduct?.manufacturerName || null,
          productCategory: matchedProduct?.productCategory || null,
          modelNumber: matchedProduct?.modelNumber || null,
          description: matchedProduct?.description || null,
          imageUrl: matchedProduct?.imageUrl || null,
          referenceImages: matchedProduct?.referenceImages || {},
          ingredients: matchedProduct?.ingredients || null,
          allergens: matchedProduct?.allergens || [],
          nutritionalInfo: matchedProduct?.nutritionalInfo || null,
          materials: matchedProduct?.materials || null,
          storageInstructions: matchedProduct?.storageInstructions || null,
          usageInstructions: matchedProduct?.usageInstructions || null,
          packageQuantity: matchedProduct?.packageQuantity || null,
          specifications: matchedProduct?.specifications || {},
          countryOfManufacture: matchedProduct?.countryOfManufacture || null,
          officialWebsite: matchedProduct?.officialWebsite || null,
          pricing: matchedProduct?.pricing || null,
          sourcesTried,
          expiresAt: new Date(Date.now() + ttlMs),
        },
        { upsert: true, new: true }
      );
    } catch {
      // Non-fatal cache write failure
    }
  }

  if (matchedProduct) {
    return {
      provider: matchedProduct.matchedProvider,
      available: true,
      status: 'ok',
      data: { ...matchedProduct, sourcesTried },
      reason: null,
      checkedAt: new Date().toISOString(),
    };
  }

  return {
    ...unavailableProvider('barcode_lookup', 'Product not found across configured public product databases.'),
    data: { found: false, sourcesTried },
  };
}

async function fetchExchangeRates(base = 'USD', userId = null) {
  if (config.isTest) {
    return unavailableProvider('exchange_rates', 'External currency API skipped in offline test mode.');
  }

  const endpoint = config.providers.exchangeRateApiKey
    ? `https://v6.exchangerate-api.com/v6/${encodeURIComponent(config.providers.exchangeRateApiKey)}/latest/${encodeURIComponent(base)}`
    : `https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`;

  const res = await executeProviderRequest({
    provider: 'exchange_rates',
    endpoint,
    timeoutMs: 4500,
    retries: 0,
    cacheKey: `fx:${base}`,
    cacheTtlMs: 60 * 60 * 1000,
    userId,
  });

  if (res.status !== 'ok') return res;
  const rates = res.data?.rates || res.data?.conversion_rates || null;
  if (!rates) {
    return unavailableProvider('exchange_rates', 'Exchange rate response did not include rate table.');
  }
  return {
    ...res,
    data: {
      base,
      rates: {
        USD: rates.USD || null,
        PKR: rates.PKR || null,
        EUR: rates.EUR || null,
        GBP: rates.GBP || null,
      },
      updatedAt: res.data?.time_last_update_utc || new Date().toISOString(),
    },
  };
}

async function queryFactCheck(claim, userId = null) {
  const apiKey = config.providers.factCheckApiKey;
  if (!apiKey) {
    return unavailableProvider('google_fact_check', 'FACT_CHECK_API_KEY is not configured.');
  }
  const res = await executeProviderRequest({
    provider: 'google_fact_check',
    endpoint: `https://factchecktools.googleapis.com/v1alpha1/claims:search?query=${encodeURIComponent(claim)}&key=${encodeURIComponent(apiKey)}`,
    cacheKey: `fc:${claim.slice(0, 120)}`,
    userId,
  });
  if (res.status !== 'ok') return res;
  const claims = Array.isArray(res.data?.claims) ? res.data.claims : [];
  return {
    ...res,
    data: {
      matchCount: claims.length,
      claims: claims.slice(0, 5).map((c) => ({
        text: c.text,
        claimant: c.claimant || null,
        reviews: (c.claimReview || []).map((r) => ({
          publisher: r.publisher?.name || 'Unknown',
          site: r.publisher?.site || '',
          url: r.url,
          title: r.title,
          rating: r.textualRating,
          reviewDate: r.reviewDate || null,
        })),
      })),
    },
  };
}

const GEMINI_MODEL_PRIORITY = ['gemini-3-flash-preview', 'gemini-3.1-flash-lite-preview', 'gemini-flash-latest'];

async function callGeminiGenerate({
  prompt,
  systemInstruction = '',
  inlineImages = [],
  responseMimeType = null,
  temperature = 0.25,
  maxOutputTokens = 2048,
  timeoutMs = 12000,
  cacheKey = null,
  userId = null,
}) {
  const apiKey = config.providers.geminiApiKey;
  if (!apiKey || config.isTest) {
    return { available: false, status: 'unavailable', provider: 'gemini_ai', model: null, text: null, reason: 'GEMINI_API_KEY unavailable or test mode active.' };
  }

  const userParts = [{ text: String(prompt || '').slice(0, 12000) }];
  for (const img of (inlineImages || []).slice(0, 2)) {
    if (img?.mimeType && img?.data) {
      userParts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
    }
  }

  const generationConfig = { temperature, maxOutputTokens };
  if (responseMimeType) generationConfig.responseMimeType = responseMimeType;

  const payload = {
    ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
    contents: [{ role: 'user', parts: userParts }],
    generationConfig,
  };

  let lastReason = 'Gemini API request failed.';
  for (const model of GEMINI_MODEL_PRIORITY) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const res = await executeProviderRequest({
      provider: 'gemini_ai',
      endpoint,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      data: payload,
      timeoutMs,
      retries: 0,
      cacheKey: cacheKey ? `${cacheKey}:${model}` : null,
      cacheTtlMs: 10 * 60 * 1000,
      userId,
    });

    const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
    if (res.status === 'ok' && text) {
      return { available: true, status: 'ok', provider: 'gemini_ai', model, text, reason: null };
    }
    lastReason = res.reason || lastReason;
    if (res.status === 'rate_limited') {
      return { available: false, status: 'rate_limited', provider: 'gemini_ai', model, text: null, reason: res.reason };
    }
  }

  return { available: false, status: 'error', provider: 'gemini_ai', model: null, text: null, reason: lastReason };
}

async function queryConfiguredAiAssistant(prompt, systemContext, userId = null) {
  if (config.providers.geminiApiKey && !config.isTest) {
    const res = await callGeminiGenerate({
      prompt,
      systemInstruction: systemContext,
      temperature: 0.3,
      maxOutputTokens: 2048,
      timeoutMs: 12000,
      userId,
    });
    if (res.available && res.text) {
      return { available: true, provider: `gemini_ai (${res.model})`, model: res.model, reply: res.text };
    }
  }

  if (config.providers.openAiApiKey && !config.isTest) {
    const res = await executeProviderRequest({
      provider: 'openai_ai',
      endpoint: 'https://api.openai.com/v1/chat/completions',
      method: 'POST',
      headers: { Authorization: `Bearer ${config.providers.openAiApiKey}` },
      data: {
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemContext },
          { role: 'user', content: prompt },
        ],
        temperature: 0.3,
        max_tokens: 700,
      },
      timeoutMs: 8000,
      retries: 0,
      userId,
    });
    const text = res.data?.choices?.[0]?.message?.content;
    if (res.status === 'ok' && text) {
      return { available: true, provider: 'openai_ai', reply: text };
    }
  }

  return { available: false, provider: 'rule_based_fallback', reply: null };
}

function getAllProviderStatuses() {
  return {
    smtp: { configured: isSmtpConfigured(), requiredFor: 'Production email OTP & security alerts' },
    twilio: { configured: isTwilioConfigured(), requiredFor: 'SMS OTP delivery' },
    googleSafeBrowsing: { configured: Boolean(config.providers.googleSafeBrowsingApiKey), requiredFor: 'Google Safe Browsing threat lookup' },
    virusTotal: { configured: Boolean(config.providers.virusTotalApiKey), requiredFor: 'VirusTotal URL/file hash intelligence' },
    urlhaus: { configured: Boolean(config.providers.urlhausApiKey), requiredFor: 'abuse.ch URLhaus malware URL lookup' },
    abuseIpDb: { configured: Boolean(config.providers.abuseIpDbApiKey), requiredFor: 'AbuseIPDB IP reputation' },
    hibp: { configured: Boolean(config.providers.hibpApiKey), requiredFor: 'Email data breach lookup' },
    factCheck: { configured: Boolean(config.providers.factCheckApiKey), requiredFor: 'Google Fact Check Tools API' },
    barcodeLookup: { configured: Boolean(config.providers.barcodeLookupApiKey), requiredFor: 'Commercial barcode lookup (OpenFoodFacts / UPCitemdb fallback active)' },
    geminiAi: { configured: Boolean(config.providers.geminiApiKey), requiredFor: 'Google Gemini product & security analysis' },
    aiAssistantLlm: { configured: Boolean(config.providers.geminiApiKey || config.providers.openAiApiKey), requiredFor: 'LLM-powered assistant (Rule-based fallback active)' },
    redis: { configured: Boolean(config.redisUrl), requiredFor: 'BullMQ background queue (In-process fallback active)' },
  };
}

module.exports = {
  lookupBarcode,
  fetchExchangeRates,
  queryFactCheck,
  callGeminiGenerate,
  queryConfiguredAiAssistant,
  getAllProviderStatuses,
};
