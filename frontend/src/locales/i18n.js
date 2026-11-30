import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  en: {
    translation: {
      appName: 'AI Website Detector',
      tagline: 'Detect. Verify. Protect.',
      login: 'Login',
      register: 'Register',
      dashboard: 'Dashboard',
      universalScanner: 'Universal AI Scanner',
      websiteDetector: 'Website Detector',
      linkDetector: 'Link Detector',
      productVerification: 'Product Verification',
      priceIntelligence: 'Price Intelligence',
      scanHistory: 'Scan History',
      aiAssistant: 'AI Security Assistant',
      settings: 'Settings',
      logout: 'Logout',
    },
  },
  ur: {
    translation: {
      appName: 'AI Website Detector',
      tagline: 'شناخت کریں۔ تصدیق کریں۔ تحفظ فراہم کریں۔',
      login: 'لاگ ان',
      register: 'رجسٹر کریں',
      dashboard: 'ڈیش بورڈ',
      universalScanner: 'یونیورسل AI اسکینر',
      websiteDetector: 'ویب سائٹ ڈیٹیکٹر',
      linkDetector: 'لنک ڈیٹیکٹر',
      productVerification: 'مصنوعات کی تصدیق',
      priceIntelligence: 'قیمتوں کا تجزیہ',
      scanHistory: 'اسکین ہسٹری',
      aiAssistant: 'AI سیکیورٹی اسسٹنٹ',
      settings: 'ترتیبات',
      logout: 'لاگ آؤٹ',
    },
  },
};

const savedLang =
  typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.getItem === 'function'
    ? window.localStorage.getItem('awd_lang') || 'en'
    : 'en';

i18n.use(initReactI18next).init({
  resources,
  lng: savedLang,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
