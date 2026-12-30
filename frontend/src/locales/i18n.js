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
      domainIntel: 'Domain Intelligence',
      brandProtection: 'Brand & Clone Protection',
      scanHistory: 'Scan History',
      aiAssistant: 'AI Security Assistant',
      settings: 'Settings',
      logout: 'Logout',
    },
  },
};

if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function') {
  window.localStorage.setItem('awd_lang', 'en');
}

i18n.use(initReactI18next).init({
  resources,
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
