const AUTHORITATIVE_BRAND_RECORDS = {
  sony: {
    officialName: 'Sony Group Corporation',
    officialDomains: ['sony.com', 'sony.net'],
    publicAddress: '1-7-1 Konan, Minato-ku, Tokyo 108-0075, Japan',
    verificationPortalHint: 'Verify serial numbers through regional Sony Electronics support portals.',
    recordSource: 'Public corporate registry reference',
  },
  apple: {
    officialName: 'Apple Inc.',
    officialDomains: ['apple.com', 'checkcoverage.apple.com'],
    publicAddress: 'One Apple Park Way, Cupertino, CA 95014, USA',
    verificationPortalHint: 'Verify device serial coverage exclusively at checkcoverage.apple.com.',
    recordSource: 'Public corporate registry reference',
  },
  samsung: {
    officialName: 'Samsung Electronics Co., Ltd.',
    officialDomains: ['samsung.com', 'samsung.com.pk'],
    publicAddress: '129 Samsung-ro, Yeongtong-gu, Suwon-si, Gyeonggi-do, South Korea',
    verificationPortalHint: 'Check IMEI/serial registration on official regional Samsung Members or samsung.com portals.',
    recordSource: 'Public corporate registry reference',
  },
  nike: {
    officialName: 'NIKE, Inc.',
    officialDomains: ['nike.com'],
    publicAddress: 'One Bowerman Drive, Beaverton, OR 97005, USA',
    verificationPortalHint: 'Verify style codes and retailers via nike.com authorized channels.',
    recordSource: 'Public corporate registry reference',
  },
  adidas: {
    officialName: 'adidas AG',
    officialDomains: ['adidas.com', 'adidas.co.uk'],
    publicAddress: 'Adi-Dassler-Strasse 1, 91074 Herzogenaurach, Germany',
    verificationPortalHint: 'Verify article SKU codes via official adidas regional stores.',
    recordSource: 'Public corporate registry reference',
  },
  dyson: {
    officialName: 'Dyson Technology Limited',
    officialDomains: ['dyson.com'],
    publicAddress: 'Tetbury Hill, Malmesbury, Wiltshire SN16 0RP, United Kingdom',
    verificationPortalHint: 'Register and verify machine serial numbers at dyson.com.',
    recordSource: 'Public corporate registry reference',
  },
  rolex: {
    officialName: 'Rolex SA',
    officialDomains: ['rolex.com'],
    publicAddress: 'Rue Francois-Dussaud 3-5-7, 1211 Geneva 26, Switzerland',
    verificationPortalHint: 'Rolex serial authentication requires physical inspection at an Official Rolex Jeweler.',
    recordSource: 'Public corporate registry reference',
  },
  gucci: {
    officialName: 'Guccio Gucci S.p.A.',
    officialDomains: ['gucci.com'],
    publicAddress: 'Via Tornabuoni 73/r, 50123 Florence, Italy',
    verificationPortalHint: 'Authenticate via official Gucci boutiques or NFC tags inside the official Gucci app.',
    recordSource: 'Public corporate registry reference',
  },
  chanel: {
    officialName: 'CHANEL',
    officialDomains: ['chanel.com'],
    publicAddress: '135 Avenue Charles de Gaulle, 92200 Neuilly-sur-Seine, France',
    verificationPortalHint: 'Verify serialized plaques via authorized Chanel boutiques.',
    recordSource: 'Public corporate registry reference',
  },
  logitech: {
    officialName: 'Logitech International S.A.',
    officialDomains: ['logitech.com', 'support.logi.com'],
    publicAddress: 'Route de Apples 39, 1143 Apples, Switzerland',
    verificationPortalHint: 'Register P/N and S/N at support.logi.com.',
    recordSource: 'Public corporate registry reference',
  },
  nestle: {
    officialName: 'Nestle S.A.',
    officialDomains: ['nestle.com', 'nestle.pk'],
    publicAddress: 'Avenue Nestle 55, 1800 Vevey, Switzerland',
    verificationPortalHint: 'Consumer product inquiries via official regional Nestle websites.',
    recordSource: 'Public corporate registry reference',
  },
  unilever: {
    officialName: 'Unilever PLC',
    officialDomains: ['unilever.com', 'unilever.pk'],
    publicAddress: '100 Victoria Embankment, London EC4Y 0DY, United Kingdom',
    verificationPortalHint: 'Check consumer care helplines listed on official packaging.',
    recordSource: 'Public corporate registry reference',
  },
  loreal: {
    officialName: "L'Oreal S.A.",
    officialDomains: ['loreal.com', 'lorealparisusa.com'],
    publicAddress: '14 Rue Royale, 75008 Paris, France',
    verificationPortalHint: 'Validate batch codes against official brand portals.',
    recordSource: 'Public corporate registry reference',
  },
  daraz: {
    officialName: 'Daraz Pakistan (Pvt.) Ltd.',
    officialDomains: ['daraz.pk'],
    publicAddress: 'Karachi / Lahore, Pakistan',
    verificationPortalHint: 'Verify DarazMall flagship store badges strictly on daraz.pk.',
    recordSource: 'Public corporate registry reference',
  },
  paypal: {
    officialName: 'PayPal Holdings, Inc.',
    officialDomains: ['paypal.com'],
    publicAddress: '2211 North First Street, San Jose, CA 95131, USA',
    verificationPortalHint: 'PayPal logins and support occur strictly on paypal.com.',
    recordSource: 'Public corporate registry reference',
  },
  microsoft: {
    officialName: 'Microsoft Corporation',
    officialDomains: ['microsoft.com'],
    publicAddress: 'One Microsoft Way, Redmond, WA 98052, USA',
    verificationPortalHint: 'Verify hardware warranty at account.microsoft.com/devices.',
    recordSource: 'Public corporate registry reference',
  },
  google: {
    officialName: 'Google LLC',
    officialDomains: ['google.com', 'store.google.com'],
    publicAddress: '1600 Amphitheatre Parkway, Mountain View, CA 94043, USA',
    verificationPortalHint: 'Verify Pixel IMEI/serial at store.google.com.',
    recordSource: 'Public corporate registry reference',
  },
  easypaisa: {
    officialName: 'Telenor Microfinance Bank / Easypaisa',
    officialDomains: ['easypaisa.com.pk'],
    publicAddress: 'Islamabad / Karachi, Pakistan',
    verificationPortalHint: 'Official portal is easypaisa.com.pk (never share MPIN or OTP).',
    recordSource: 'Public corporate registry reference',
  },
  jazzcash: {
    officialName: 'Mobilink Microfinance Bank / JazzCash',
    officialDomains: ['jazzcash.com.pk'],
    publicAddress: 'Islamabad, Pakistan',
    verificationPortalHint: 'Official portal is jazzcash.com.pk (never share MPIN or OTP).',
    recordSource: 'Public corporate registry reference',
  },
};

const AUTHORITATIVE_BRAND_DOMAINS = Object.fromEntries(
  Object.entries(AUTHORITATIVE_BRAND_RECORDS).map(([k, v]) => [k, v.officialDomains])
);

function lookupManufacturerRecord(brandName = '') {
  const cleaned = String(brandName || '').trim();
  if (!cleaned) {
    return {
      claimedBrand: null,
      officialName: null,
      officialDomains: [],
      publicAddress: null,
      verificationPortalHint: null,
      authoritativePortalAvailable: false,
      recordSource: null,
      status: 'Not provided',
    };
  }

  const normalized = cleaned.toLowerCase().replace(/[^a-z0-9]/g, '');
  const matchedEntry =
    AUTHORITATIVE_BRAND_RECORDS[cleaned.toLowerCase()] ||
    Object.entries(AUTHORITATIVE_BRAND_RECORDS).find(([k]) => normalized.includes(k) || k.includes(normalized))?.[1] ||
    null;

  if (!matchedEntry) {
    return {
      claimedBrand: cleaned,
      officialName: null,
      officialDomains: [],
      publicAddress: null,
      verificationPortalHint: null,
      authoritativePortalAvailable: false,
      recordSource: null,
      status: 'Manufacturer verification unavailable',
    };
  }

  return {
    claimedBrand: cleaned,
    officialName: matchedEntry.officialName,
    officialDomains: matchedEntry.officialDomains,
    publicAddress: matchedEntry.publicAddress,
    verificationPortalHint: matchedEntry.verificationPortalHint,
    authoritativePortalAvailable: true,
    recordSource: matchedEntry.recordSource,
    status: 'Manufacturer record matched',
  };
}

module.exports = {
  AUTHORITATIVE_BRAND_RECORDS,
  AUTHORITATIVE_BRAND_DOMAINS,
  lookupManufacturerRecord,
};
