import QRCode from 'qrcode';
import type { EmergencyProfile, WallpaperTheme } from '../types/pulse';

export interface ThemePalette {
  bgTop: string;
  bgBottom: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentText: string;
  qrDark: string;
  qrLight: string;
}

export const WALLPAPER_PALETTES: Record<WallpaperTheme, ThemePalette> = {
  obsidian: {
    bgTop: '#0B0D10',
    bgBottom: '#12161B',
    cardBg: '#12161B',
    cardBorder: '#262C36',
    textPrimary: '#F5F5F2',
    textSecondary: '#9299A3',
    accent: '#E54855',
    accentText: '#FFFFFF',
    qrDark: '#0B0D10',
    qrLight: '#FFFFFF',
  },
  alpine: {
    bgTop: '#F7F7F5',
    bgBottom: '#EFEFEB',
    cardBg: '#FFFFFF',
    cardBorder: '#E9EAEB',
    textPrimary: '#17191D',
    textSecondary: '#737982',
    accent: '#E54855',
    accentText: '#FFFFFF',
    qrDark: '#17191D',
    qrLight: '#FFFFFF',
  },
  crimson: {
    bgTop: '#22090F',
    bgBottom: '#110508',
    cardBg: '#2B0C14',
    cardBorder: '#501928',
    textPrimary: '#F5F5F2',
    textSecondary: '#E7A7B1',
    accent: '#E54855',
    accentText: '#FFFFFF',
    qrDark: '#1A050A',
    qrLight: '#FFFFFF',
  },
  slate: {
    bgTop: '#12161B',
    bgBottom: '#191E25',
    cardBg: '#191E25',
    cardBorder: '#2E3540',
    textPrimary: '#F5F5F2',
    textSecondary: '#9299A3',
    accent: '#D69B42',
    accentText: '#0B0D10',
    qrDark: '#0B0D10',
    qrLight: '#FFFFFF',
  },
};

export function buildEmergencyQrPayload(profile: EmergencyProfile): string {
  const share = profile.qrShare;
  const lines: string[] = ['EMERGENCY MEDICAL ID (ICE)'];

  if (share.includeName && profile.fullName.trim()) {
    lines.push(`NAME: ${profile.fullName.trim()}`);
  }
  if (share.includeDob && profile.dateOfBirth.trim()) {
    lines.push(`DOB: ${profile.dateOfBirth.trim()}`);
  }
  if (share.includeBloodGroup && profile.bloodGroup !== 'Not provided') {
    lines.push(`BLOOD: ${profile.bloodGroup}`);
  }
  if (share.includeAllergies && profile.allergies.trim()) {
    lines.push(`ALLERGIES: ${profile.allergies.trim()}`);
  }
  if (share.includeConditions && profile.conditions.trim()) {
    lines.push(`CONDITIONS: ${profile.conditions.trim()}`);
  }
  if (share.includeMedications && profile.medications.trim()) {
    lines.push(`MEDS: ${profile.medications.trim()}`);
  }
  if (profile.organDonor) {
    lines.push('ORGAN DONOR: YES');
  }
  if (share.includeContacts && profile.contacts.length > 0) {
    profile.contacts.slice(0, 3).forEach((contact, idx) => {
      lines.push(
        `ICE ${idx + 1}: ${contact.name} (${contact.relation}) ${contact.phone}`
      );
    });
  }
  if (profile.languageNote.trim()) {
    lines.push(`LANG: ${profile.languageNote.trim()}`);
  }
  if (share.includeNotes && profile.medicalNotes.trim()) {
    lines.push(`NOTES: ${profile.medicalNotes.trim()}`);
  }

  return lines.join('\n');
}

export async function renderQrDataUrl(profile: EmergencyProfile): Promise<string> {
  return QRCode.toDataURL(buildEmergencyQrPayload(profile), {
    width: 480,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0B0D10',
      light: '#FFFFFF',
    },
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitToWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 1 && ctx.measureText(`${clipped}...`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}...`;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return y + lineHeight;
  let line = '';
  let currentY = y;
  let lineCount = 0;

  for (let i = 0; i < words.length; i++) {
    const word = fitToWidth(ctx, words[i], maxWidth);
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      lineCount += 1;
      if (lineCount >= maxLines) {
        ctx.fillText(fitToWidth(ctx, `${line}...`, maxWidth), x, currentY);
        return currentY + lineHeight;
      }
      ctx.fillText(line, x, currentY);
      line = word;
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(fitToWidth(ctx, line, maxWidth), x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

export async function renderLockScreenWallpaper(
  profile: EmergencyProfile,
  width = 1080,
  height = 2400
): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const palette = WALLPAPER_PALETTES[profile.wallpaperTheme];

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, palette.bgTop);
  grad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle =
    profile.wallpaperTheme === 'alpine'
      ? 'rgba(15, 23, 42, 0.04)'
      : 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 2;
  const step = 90;
  for (let gx = step; gx < width; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = step; gy < height; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  const cardTop = profile.clockClearance === 'tall' ? 840 : 710;
  const padX = 64;
  const cardW = width - padX * 2;
  const cardH = height - cardTop - 150;

  drawRoundedRect(ctx, padX, cardTop, cardW, cardH, 44);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = palette.cardBorder;
  ctx.stroke();

  const headerH = 126;
  ctx.save();
  drawRoundedRect(ctx, padX, cardTop, cardW, headerH, 44);
  ctx.clip();
  ctx.fillStyle = palette.accent;
  ctx.fillRect(padX, cardTop, cardW, headerH);
  ctx.restore();
  ctx.fillStyle = palette.accent;
  ctx.fillRect(padX, cardTop + 80, cardW, 46);

  const crossCx = padX + 74;
  const crossCy = cardTop + 63;
  ctx.fillStyle = palette.accentText;
  drawRoundedRect(ctx, crossCx - 22, crossCy - 7, 44, 14, 4);
  ctx.fill();
  drawRoundedRect(ctx, crossCx - 7, crossCy - 22, 14, 44, 4);
  ctx.fill();

  ctx.fillStyle = palette.accentText;
  ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('IN CASE OF EMERGENCY', padX + 118, cardTop + 75);

  if (profile.bloodGroup !== 'Not provided') {
    ctx.font = '700 42px "JetBrains Mono", monospace';
    const bloodText = profile.bloodGroup;
    const bloodMetrics = ctx.measureText(bloodText);
    ctx.fillText(bloodText, padX + cardW - bloodMetrics.width - 48, cardTop + 77);
  }

  let cursorY = cardTop + headerH + 68;
  const innerX = padX + 48;
  const innerW = cardW - 96;

  ctx.fillStyle = palette.textPrimary;
  ctx.font = '700 58px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText((profile.fullName || 'Medical ID').slice(0, 26), innerX, cursorY);
  cursorY += 46;

  const metaParts = [
    profile.dateOfBirth ? `DOB ${profile.dateOfBirth}` : null,
    profile.city || null,
    profile.organDonor ? 'Organ Donor' : null,
  ].filter(Boolean);
  if (metaParts.length > 0) {
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '500 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(metaParts.join('  ·  '), innerX, cursorY);
    cursorY += 48;
  } else {
    cursorY += 16;
  }

  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, cursorY);
  ctx.lineTo(innerX + innerW, cursorY);
  ctx.stroke();
  cursorY += 54;

  const drawField = (label: string, value: string, highlight = false) => {
    ctx.fillStyle = highlight ? palette.accent : palette.textSecondary;
    ctx.font = '700 23px "JetBrains Mono", monospace';
    ctx.fillText(label, innerX, cursorY);
    cursorY += 40;

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '600 32px "Plus Jakarta Sans", system-ui, sans-serif';
    cursorY = wrapText(ctx, value, innerX, cursorY, innerW, 42, 2);
    cursorY += 26;
  };

  drawField(
    'ALLERGIES',
    profile.allergies.trim() || 'Not provided',
    Boolean(profile.allergies.trim())
  );

  const condMed = [profile.conditions.trim(), profile.medications.trim()]
    .filter(Boolean)
    .join(' · ');
  drawField('CONDITIONS & MEDICATIONS', condMed || 'Not provided');

  ctx.strokeStyle = palette.cardBorder;
  ctx.beginPath();
  ctx.moveTo(innerX, cursorY);
  ctx.lineTo(innerX + innerW, cursorY);
  ctx.stroke();
  cursorY += 48;

  const qrSize = 310;
  const qrX = innerX + innerW - qrSize;
  const contactsMaxW = innerW - qrSize - 40;

  let contactY = cursorY;
  const topContacts = profile.contacts.slice(0, 2);
  if (topContacts.length === 0) {
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText('EMERGENCY CONTACTS', innerX, contactY);
    contactY += 38;
    ctx.font = '500 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('No contacts provided', innerX, contactY);
    contactY += 48;
  } else {
    topContacts.forEach((contact, idx) => {
      ctx.fillStyle = palette.textSecondary;
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.fillText(`EMERGENCY CONTACT ${idx + 1}`, innerX, contactY);
      contactY += 36;

      ctx.fillStyle = palette.textPrimary;
      ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
      const labelStr = `${contact.name}${contact.relation ? ` (${contact.relation})` : ''}`;
      contactY = wrapText(ctx, labelStr, innerX, contactY, contactsMaxW, 38, 1);

      ctx.fillStyle = palette.accent;
      ctx.font = '700 34px "JetBrains Mono", monospace';
      ctx.fillText(contact.phone, innerX, contactY + 4);
      contactY += 60;
    });
  }

  if (profile.languageNote.trim()) {
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '500 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Spoken: ${profile.languageNote.trim()}`, innerX, contactY + 12);
  }

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, buildEmergencyQrPayload(profile), {
    width: qrSize - 24,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: palette.qrDark,
      light: palette.qrLight,
    },
  });

  drawRoundedRect(ctx, qrX, cursorY - 14, qrSize, qrSize + 52, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.drawImage(qrCanvas, qrX + 12, cursorY - 2, qrSize - 24, qrSize - 24);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  const scanLabel = 'SCAN OFFLINE ICE QR';
  const scanW = ctx.measureText(scanLabel).width;
  ctx.fillText(scanLabel, qrX + (qrSize - scanW) / 2, cursorY + qrSize + 20);

  ctx.fillStyle = palette.textSecondary;
  ctx.font = '500 24px "Plus Jakarta Sans", system-ui, sans-serif';
  const footerText = 'First Responders: Scan QR with any camera — no internet required';
  const fw = ctx.measureText(footerText).width;
  ctx.fillText(footerText, (width - fw) / 2, height - 76);

  return canvas.toDataURL('image/png');
}
