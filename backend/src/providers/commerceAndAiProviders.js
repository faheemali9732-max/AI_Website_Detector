const config = require('../config/env');
const { ProductCatalogCache } = require('../models');
const { executeProviderRequest, unavailableProvider } = require('./baseProvider');
const { isSmtpConfigured, isTwilioConfigured } = require('./communicationProviders');
const { isIsbnCode } = require('../services/contentClassifierService');

const PUBLIC_HEADERS = {
  'User-Agent': 'AIWebsiteDetector/2.0 (https://localhost; support@aiwebsitedetector.local)',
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

function normalizeGoogleBooksProduct(raw, code) {
  const vol = Array.isArray(raw?.items) ? raw.items[0]?.volumeInfo : null;
  if (!vol?.title) return null;
  const authors = Array.isArray(vol.authors) ? vol.authors.join(', ') : null;
  const img = vol.imageLinks?.thumbnail || vol.imageLinks?.smallThumbnail || null;
  const safeImg = img ? img.replace(/^http:\/\//i, 'https://') : null;
  return {
    found: true,
    matchedProvider: 'google_books',
    title: vol.title,
    productName: vol.title,
    brand: vol.publisher || authors || 'Published Book',
    brandName: vol.publisher || authors || 'Published Book',
    manufacturerName: vol.publisher || authors || null,
    category: Array.isArray(vol.categories) && vol.categories.length ? `Books / ${vol.categories[0]}` : 'Books & ISBN',
    productCategory: Array.isArray(vol.categories) && vol.categories.length ? `Books / ${vol.categories[0]}` : 'Books & ISBN',
    modelNumber: code,
    description: vol.description ? String(vol.description).slice(0, 600) : null,
    barcode: code,
    gtin: code.length === 13 ? code : null,
    ean: code.length === 13 ? code : null,
    isbn: code,
    imageUrl: safeImg,
    referenceImages: safeImg ? { front: safeImg } : {},
    packageQuantity: vol.pageCount ? `${vol.pageCount} pages` : null,
    specifications: {
      authors: authors || null,
      publisher: vol.publisher || null,
      publishedDate: vol.publishedDate || null,
      pageCount: vol.pageCount || null,
      language: vol.language || null,
    },
    countryOfManufacture: null,
    officialWebsite: vol.infoLink || vol.canonicalVolumeLink || null,
    stores: [],
    pricing: null,
  };
}

function normalizeOpenLibraryProduct(raw, code) {
  const key = `ISBN:${code}`;
  const book = raw?.[key];
  if (!book?.title) return null;
  const authors = Array.isArray(book.authors) ? book.authors.map((a) => a.name).filter(Boolean).join(', ') : null;
  const publishers = Array.isArray(book.publishers) ? book.publishers.map((p) => p.name).filter(Boolean).join(', ') : null;
  const coverUrl = book.cover?.large || book.cover?.medium || book.cover?.small || null;
  return {
    found: true,
    matchedProvider: 'open_library',
    title: book.title,
    productName: book.title,
    brand: publishers || authors || 'Published Book',
    brandName: publishers || authors || 'Published Book',
    manufacturerName: publishers || authors || null,
    category: 'Books & ISBN',
    productCategory: 'Books & ISBN',
    modelNumber: code,
    description: typeof book.notes === 'string' ? book.notes.slice(0, 600) : null,
    barcode: code,
    gtin: code.length === 13 ? code : null,
    ean: code.length === 13 ? code : null,
    isbn: code,
    imageUrl: coverUrl,
    referenceImages: coverUrl ? { front: coverUrl } : {},
    packageQuantity: book.number_of_pages ? `${book.number_of_pages} pages` : null,
    specifications: {
      authors: authors || null,
      publisher: publishers || null,
      publishedDate: book.publish_date || null,
      pageCount: book.number_of_pages || null,
      subjects: Array.isArray(book.subjects) ? book.subjects.slice(0, 5).map((s) => s.name).join(', ') : null,
    },
    countryOfManufacture: null,
    officialWebsite: book.url || null,
    stores: [],
    pricing: null,
  };
}

function normalizeOpenLibrarySearchProduct(raw, code) {
  const doc = Array.isArray(raw?.docs) ? raw.docs[0] : null;
  if (!doc?.title) return null;
  const authors = Array.isArray(doc.author_name) ? doc.author_name.join(', ') : null;
  const publishers = Array.isArray(doc.publisher) ? doc.publisher.slice(0, 3).join(', ') : null;
  const coverUrl = doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : null;
  return {
    found: true,
    matchedProvider: 'open_library',
    title: doc.title,
    productName: doc.title,
    brand: publishers || authors || 'Published Book',
    brandName: publishers || authors || 'Published Book',
    manufacturerName: publishers || authors || null,
    category: 'Books & ISBN',
    productCategory: 'Books & ISBN',
    modelNumber: code,
    description: Array.isArray(doc.subject) ? `Subjects: ${doc.subject.slice(0, 6).join(', ')}` : null,
    barcode: code,
    gtin: code.length === 13 ? code : null,
    ean: code.length === 13 ? code : null,
    isbn: code,
    imageUrl: coverUrl,
    referenceImages: coverUrl ? { front: coverUrl } : {},
    packageQuantity: doc.number_of_pages_median ? `${doc.number_of_pages_median} pages` : null,
    specifications: {
      authors: authors || null,
      publisher: publishers || null,
      publishedDate: doc.first_publish_year ? String(doc.first_publish_year) : null,
      pageCount: doc.number_of_pages_median || null,
    },
    countryOfManufacture: null,
    officialWebsite: doc.key ? `https://openlibrary.org${doc.key}` : null,
    stores: [],
    pricing: null,
  };
}

function normalizeOpenFdaDrugProduct(raw, code) {
  const item = Array.isArray(raw?.results) ? raw.results[0] : null;
  if (!item) return null;
  const openfda = item.openfda || {};
  const brand = Array.isArray(openfda.brand_name) ? openfda.brand_name[0] : null;
  const generic = Array.isArray(openfda.generic_name) ? openfda.generic_name[0] : null;
  const mfr = Array.isArray(openfda.manufacturer_name) ? openfda.manufacturer_name[0] : null;
  const title = brand || generic || null;
  if (!title) return null;
  const desc = Array.isArray(item.indications_and_usage) ? item.indications_and_usage[0] : Array.isArray(item.purpose) ? item.purpose[0] : null;
  const warnings = Array.isArray(item.warnings) ? item.warnings[0] : null;
  const usage = Array.isArray(item.dosage_and_administration) ? item.dosage_and_administration[0] : null;
  return {
    found: true,
    matchedProvider: 'openfda_drug_label',
    title,
    productName: generic && brand && generic.toLowerCase() !== brand.toLowerCase() ? `${brand} (${generic})` : title,
    brand: mfr || brand || null,
    brandName: mfr || brand || null,
    manufacturerName: mfr || null,
    category: 'Medicines & Healthcare (FDA Indexed)',
    productCategory: 'Medicines & Healthcare (FDA Indexed)',
    modelNumber: Array.isArray(openfda.product_ndc) ? openfda.product_ndc[0] : null,
    description: desc ? String(desc).slice(0, 600) : null,
    ingredients: Array.isArray(item.active_ingredient) ? item.active_ingredient.join('; ').slice(0, 500) : null,
    usageInstructions: usage ? String(usage).slice(0, 500) : null,
    storageInstructions: Array.isArray(item.storage_and_handling) ? String(item.storage_and_handling[0]).slice(0, 300) : null,
    barcode: code,
    gtin: code,
    specifications: warnings ? { safetyWarnings: String(warnings).slice(0, 400) } : {},
    countryOfManufacture: null,
    officialWebsite: 'https://open.fda.gov/',
    stores: [],
    pricing: null,
  };
}

async function lookupBarcode(barcode, userId = null, options = {}) {
  const rawTrimmed = String(barcode || '').trim();
  const compactIsbn = rawTrimmed.replace(/[-\s]/g, '').toUpperCase();
  const digits = /^\d{9}[\dX]$/.test(compactIsbn) ? compactIsbn : rawTrimmed.replace(/\D/g, '') || rawTrimmed;
  const expanded = expandUpcEToA(digits);
  const gtin13Equiv = digits.length === 14 && digits.startsWith('0') ? digits.slice(1) : null;
  const extraCodes = Array.isArray(options.additionalCodes) ? options.additionalCodes.map((c) => String(c || '').trim()).filter(Boolean) : [];
  const candidateCodes = Array.from(new Set([digits, expanded, gtin13Equiv, ...extraCodes].filter(Boolean)));
  const sourcesTried = [];

  // 1. Check MongoDB ProductCatalogCache unless bypassed
  if (!options.bypassCache && ProductCatalogCache?.db?.readyState === 1) {
    try {
      const cached = await ProductCatalogCache.findOne({ code: { $in: candidateCodes } })
        .sort({ found: -1, updatedAt: -1 })
        .lean();
      if (cached && cached.expiresAt && new Date(cached.expiresAt) > new Date()) {
        return {
          provider: cached.matchedProvider || 'mongodb_product_cache',
          available: true,
          status: cached.found ? 'ok' : 'not_found',
          cached: true,
          data: {
            found: Boolean(cached.found),
            matchedProvider: cached.matchedProvider,
            sourceType: cached.sourceType || (cached.matchedProvider === 'admin_catalog' ? 'admin_entered' : 'external_verified'),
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

  const isIsbn = isIsbnCode(digits);

  // 3. Free worldwide public product & book registries (run in parallel per code candidate for sub-5s latency)
  const isbnDefs = [
    {
      provider: 'google_books',
      buildUrl: (c) => `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(c)}`,
      parse: (raw, c) => normalizeGoogleBooksProduct(raw, c),
    },
    {
      provider: 'open_library',
      buildUrl: (c) => `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(c)}&format=json&jscmd=data`,
      parse: (raw, c) => normalizeOpenLibraryProduct(raw, c),
    },
    {
      provider: 'open_library_search',
      buildUrl: (c) => `https://openlibrary.org/search.json?isbn=${encodeURIComponent(c)}&fields=key,title,author_name,publisher,first_publish_year,number_of_pages_median,cover_i,subject`,
      parse: (raw, c) => normalizeOpenLibrarySearchProduct(raw, c),
    },
  ];
  const retailDefs = [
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
  const pharmaDefs = options.isPharmaceuticalCandidate
    ? [
        {
          provider: 'openfda_drug_label',
          buildUrl: (c) => `https://api.fda.gov/drug/label.json?search=openfda.upc:"${encodeURIComponent(c)}"&limit=1`,
          parse: (raw, c) => normalizeOpenFdaDrugProduct(raw, c),
        },
      ]
    : [];
  const publicLookupDefs = isIsbn ? [...isbnDefs, ...retailDefs] : [...retailDefs, ...pharmaDefs];

  let matchedProduct = null;
  let anyReachableNotFound = false;

  for (const codeCandidate of candidateCodes) {
    const cleanIsbn10 = codeCandidate.length === 10 && isIsbnCode(codeCandidate);
    if (!/^\d{8,14}$/.test(codeCandidate) && !cleanIsbn10) continue;

    const settled = await Promise.allSettled(
      publicLookupDefs.map(async (def) => {
        const provRes = await executeProviderRequest({
          provider: def.provider,
          endpoint: def.buildUrl(codeCandidate),
          headers: PUBLIC_HEADERS,
          timeoutMs: 4200,
          retries: 0,
          treat404AsNotFound: true,
          cacheKey: `${def.provider}:${codeCandidate}`,
          userId,
        });
        const parsed = provRes.status === 'ok' ? def.parse(provRes.data, codeCandidate) : null;
        return { def, provRes, parsed };
      })
    );

    for (const outcome of settled) {
      if (outcome.status !== 'fulfilled') continue;
      const { def, provRes, parsed } = outcome.value;
      const effStatus = parsed ? 'ok' : (provRes.status === 'ok' || provRes.status === 'not_found') ? 'not_found' : provRes.status;
      if (effStatus === 'not_found' || effStatus === 'ok') anyReachableNotFound = true;
      sourcesTried.push({
        provider: def.provider,
        codeQueried: codeCandidate,
        status: effStatus,
      });
      if (parsed && !matchedProduct) {
        matchedProduct = parsed;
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

  if (anyReachableNotFound) {
    return {
      provider: 'barcode_lookup',
      available: true,
      status: 'not_found',
      data: { found: false, sourcesTried },
      reason: 'Barcode not present in queried free public product/book databases.',
      checkedAt: new Date().toISOString(),
    };
  }

  return {
    ...unavailableProvider('barcode_lookup', 'External product databases unavailable, rate-limited, or timed out.'),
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

function getGeminiModelPriority() {
  const configured = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL.trim()] : [];
  return Array.from(
    new Set([...configured, 'gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-3.1-flash-lite-preview', 'gemini-flash-latest'].filter(Boolean))
  );
}

async function searchCatalogByQueryHint(queryText = '', userId = null) {
  const q = String(queryText || '').trim();
  if (!q || q.length < 3 || config.isTest) {
    return { found: false, provider: 'open_food_facts_search', matchType: 'none', product: null };
  }
  const [offRes, olRes] = await Promise.allSettled([
    executeProviderRequest({
      provider: 'open_food_facts_search',
      endpoint: `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=2`,
      headers: PUBLIC_HEADERS,
      timeoutMs: 5500,
      retries: 1,
      treat404AsNotFound: true,
      cacheKey: `off-search:${q.toLowerCase().slice(0, 80)}`,
      userId,
    }),
    executeProviderRequest({
      provider: 'open_library_search',
      endpoint: `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=2&fields=key,title,author_name,publisher,first_publish_year,number_of_pages_median,cover_i,isbn`,
      headers: PUBLIC_HEADERS,
      timeoutMs: 5500,
      retries: 0,
      treat404AsNotFound: true,
      cacheKey: `ol-search:${q.toLowerCase().slice(0, 80)}`,
      userId,
    }),
  ]);
  const offProv = offRes.status === 'fulfilled' ? offRes.value : null;
  const first = Array.isArray(offProv?.data?.products) ? offProv.data.products[0] : null;
  if (offProv?.status === 'ok' && first && (first.product_name || first.brands)) {
    const parsed = normalizeOpenFactsProduct('open_food_facts_search', { product: first }, first.code || 'OCR_MATCH');
    if (parsed) {
      return { found: true, provider: 'open_food_facts_search', matchType: 'query_fallback', product: parsed };
    }
  }
  const olProv = olRes.status === 'fulfilled' ? olRes.value : null;
  const olParsed = olProv?.status === 'ok' ? normalizeOpenLibrarySearchProduct(olProv.data, olProv.data?.docs?.[0]?.isbn?.[0] || 'OCR_BOOK') : null;
  if (olParsed) {
    return { found: true, provider: 'open_library', matchType: 'query_fallback', product: olParsed };
  }
  return { found: false, provider: 'open_food_facts_search', matchType: 'none', product: null };
}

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
    return {
      available: false,
      status: 'unavailable',
      provider: 'gemini_ai',
      model: null,
      text: null,
      attemptsSummary: [],
      reason: 'GEMINI_API_KEY unavailable or test mode active.',
    };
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
  let lastStatus = 'error';
  const attemptsSummary = [];
  const deadline = Date.now() + 11000;

  for (const model of getGeminiModelPriority()) {
    const remaining = deadline - Date.now();
    if (remaining < 1500) {
      lastReason = lastReason || 'Gemini enrichment time budget exceeded; fell back to deterministic analysis.';
      break;
    }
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
      timeoutMs: Math.min(timeoutMs, Math.max(4500, remaining)),
      retries: remaining > 9000 ? 1 : 0,
      retryBaseDelayMs: 350,
      cacheKey: cacheKey ? `${cacheKey}:${model}` : null,
      cacheTtlMs: 10 * 60 * 1000,
      userId,
    });

    const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
    attemptsSummary.push({
      model,
      status: res.status === 'ok' && text ? 'ok' : res.status,
      httpStatus: res.httpStatus || null,
    });

    if (res.status === 'ok' && text) {
      return {
        available: true,
        status: 'ok',
        provider: 'gemini_ai',
        model,
        text,
        attemptsSummary,
        reason: null,
      };
    }

    lastReason = res.reason || lastReason;
    lastStatus = res.status || lastStatus;
  }

  return {
    available: false,
    status: lastStatus === 'rate_limited' ? 'rate_limited' : lastStatus === 'service_unavailable' ? 'service_unavailable' : 'error',
    provider: 'gemini_ai',
    model: null,
    text: null,
    attemptsSummary,
    reason: lastReason,
  };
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
  searchCatalogByQueryHint,
  fetchExchangeRates,
  queryFactCheck,
  callGeminiGenerate,
  queryConfiguredAiAssistant,
  getAllProviderStatuses,
};
