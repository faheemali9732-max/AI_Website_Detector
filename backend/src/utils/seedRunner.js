const bcrypt = require('bcryptjs');
const { connectDatabase, disconnectDatabase } = require('../config/db');
const { User, UserSettings, ModelVersion, PriceHistory, ScamReport } = require('../models');
const logger = require('../config/logger');

async function seedDatabase() {
  await connectDatabase();

  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@aiwebsitedetector.local';
  const adminPass = process.env.SEED_ADMIN_PASSWORD || 'Admin@Detect2026!';

  let admin = await User.findOne({ email: adminEmail });
  if (!admin) {
    admin = await User.create({
      firstName: 'Security',
      lastName: 'Administrator',
      authMethod: 'email',
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPass, 10),
      role: 'admin',
      status: 'active',
      isVerified: true,
      acceptedTermsAt: new Date(),
    });
    await UserSettings.create({ userId: admin._id });
    logger.info({ email: adminEmail }, 'Seeded admin account');
  }

  // Seed initial verified PriceHistory reference points (explicitly sourced historical records for demo)
  const existingPrices = await PriceHistory.countDocuments();
  if (existingPrices === 0) {
    const baseDate = Date.now();
    const day = 24 * 60 * 60 * 1000;
    await PriceHistory.insertMany([
      { productKey: 'samsung-galaxy-a55', productName: 'Samsung Galaxy A55', retailer: 'PriceOye Reference', price: 118000, currency: 'PKR', observedAt: new Date(baseDate - 21 * day) },
      { productKey: 'samsung-galaxy-a55', productName: 'Samsung Galaxy A55', retailer: 'Mega PK Reference', price: 121000, currency: 'PKR', observedAt: new Date(baseDate - 14 * day) },
      { productKey: 'samsung-galaxy-a55', productName: 'Samsung Galaxy A55', retailer: 'Official Store Reference', price: 124999, currency: 'PKR', observedAt: new Date(baseDate - 7 * day) },
      { productKey: 'samsung-galaxy-a55', productName: 'Samsung Galaxy A55', retailer: 'Telemart Reference', price: 119500, currency: 'PKR', observedAt: new Date(baseDate - 1 * day) },
    ]);
    logger.info('Seeded baseline PriceHistory observations');
  }

  const existingModels = await ModelVersion.countDocuments();
  if (existingModels === 0) {
    await ModelVersion.insertMany([
      {
        modelName: 'url_phishing_classifier',
        taskType: 'URL & Website Threat Classification',
        algorithm: 'XGBoost / RandomForest Ensemble',
        version: '1.0.0',
        datasetName: 'Phishing & Legitimate URL Feature Corpus',
        isActive: true,
      },
      {
        modelName: 'scam_text_classifier',
        taskType: 'Multilingual SMS/Email Scam Detection',
        algorithm: 'TF-IDF + LogisticRegression',
        version: '1.0.0',
        datasetName: 'SMS/WhatsApp/Email Scam Text Corpus',
        isActive: true,
      },
    ]);
  }

  const existingReports = await ScamReport.countDocuments();
  if (existingReports === 0) {
    await ScamReport.create({
      userId: admin._id,
      category: 'website',
      target: 'http://paypa1-secure-verify.tk',
      normalizedTarget: 'http://paypa1-secure-verify.tk',
      title: 'Lookalike PayPal Credential Harvesting Domain',
      description: 'Confirmed phishing pattern substituting numeral 1 for letter l on a high-abuse .tk TLD.',
      moderationStatus: 'confirmed',
      reviewedBy: admin._id,
      reviewedAt: new Date(),
    });
  }

  logger.info('Database seed completed.');
  await disconnectDatabase();
}

seedDatabase().catch((err) => {
  logger.error({ error: err.message }, 'Database seed failed');
  process.exit(1);
});
