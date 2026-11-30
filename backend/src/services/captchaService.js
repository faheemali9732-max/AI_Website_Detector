const crypto = require('crypto');
const { CaptchaChallenge } = require('../models');
const { sha256 } = require('../security/cryptoUtils');
const AppError = require('../utils/AppError');

const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

function randomCaptchaCode(length = 6) {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += CAPTCHA_CHARS[crypto.randomInt(0, CAPTCHA_CHARS.length)];
  }
  return code;
}

function buildCaptchaSvg(code) {
  const width = 220;
  const height = 68;
  const palette = ['#38BDF8', '#818CF8', '#22D3EE', '#A78BFA', '#F8FAFC', '#60A5FA'];

  let noiseLines = '';
  for (let i = 0; i < 6; i += 1) {
    const x1 = crypto.randomInt(0, width);
    const y1 = crypto.randomInt(0, height);
    const x2 = crypto.randomInt(0, width);
    const y2 = crypto.randomInt(0, height);
    const color = palette[crypto.randomInt(0, palette.length)];
    noiseLines += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-opacity="0.35" stroke-width="1.5" />`;
  }

  let noiseDots = '';
  for (let i = 0; i < 24; i += 1) {
    const cx = crypto.randomInt(4, width - 4);
    const cy = crypto.randomInt(4, height - 4);
    const r = crypto.randomInt(1, 3);
    const color = palette[crypto.randomInt(0, palette.length)];
    noiseDots += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="0.35" />`;
  }

  let charsSvg = '';
  const startX = 22;
  const stepX = 30;
  for (let i = 0; i < code.length; i += 1) {
    const x = startX + i * stepX + crypto.randomInt(-3, 4);
    const y = 43 + crypto.randomInt(-6, 7);
    const rotate = crypto.randomInt(-18, 19);
    const color = palette[crypto.randomInt(0, palette.length)];
    const fontSize = crypto.randomInt(24, 29);
    charsSvg += `<text x="${x}" y="${y}" fill="${color}" font-family="Consolas, Monaco, monospace" font-weight="700" font-size="${fontSize}" transform="rotate(${rotate} ${x} ${y})">${code[i]}</text>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Security CAPTCHA Challenge"><rect width="100%" height="100%" rx="10" fill="#0B1426"/><rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="9" fill="none" stroke="#1E3A5F" stroke-width="1.5"/>${noiseLines}${noiseDots}${charsSvg}</svg>`;
}

async function createCaptchaChallenge(ipAddress = '') {
  const challengeId = crypto.randomUUID();
  const code = randomCaptchaCode(6);
  const a = crypto.randomInt(10, 40);
  const b = crypto.randomInt(2, 19);
  const mathAnswer = String(a + b);

  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await CaptchaChallenge.create({
    challengeId,
    answerHash: sha256(`${challengeId}:${code}`),
    accessibleAnswerHash: sha256(`${challengeId}:${mathAnswer}`),
    ipAddress,
    expiresAt,
  });

  const svg = buildCaptchaSvg(code);
  const svgDataUri = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

  return {
    challengeId,
    svgDataUri,
    accessiblePrompt: `Accessible audio/text alternative: What is ${a} + ${b}?`,
    expiresAt: expiresAt.toISOString(),
  };
}

async function verifyAndConsumeCaptcha(challengeId, answer) {
  if (!challengeId || !answer || typeof answer !== 'string') {
    throw new AppError('Incorrect CAPTCHA.', 400, 'INVALID_CAPTCHA');
  }

  const trimmed = answer.trim();
  const challenge = await CaptchaChallenge.findOneAndUpdate(
    {
      challengeId,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { usedAt: new Date() } },
    { new: false }
  ).select('+answerHash +accessibleAnswerHash');

  if (!challenge) {
    throw new AppError('CAPTCHA challenge has expired or was already used. Please refresh.', 400, 'CAPTCHA_EXPIRED');
  }

  const candidateHash = sha256(`${challengeId}:${trimmed}`);
  const matchesSvg = candidateHash === challenge.answerHash;
  const matchesAccessible = candidateHash === challenge.accessibleAnswerHash;

  if (!matchesSvg && !matchesAccessible) {
    throw new AppError('Incorrect CAPTCHA.', 400, 'INVALID_CAPTCHA');
  }

  return true;
}

module.exports = {
  createCaptchaChallenge,
  verifyAndConsumeCaptcha,
};
