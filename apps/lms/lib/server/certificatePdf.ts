import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont, type PDFPage, rgb } from "pdf-lib";
import QRCode from "qrcode";
import sharp from "sharp";
import { countryName } from "@/lib/countries";
import { CERTIFICATE_BRAND } from "./certificates";

/**
 * The GRIT Hub certificate of completion (ADR-022; design.md L27, §14
 * 2026-12-06): A4 landscape, clean. Logo top-left, a thin GRIT red rule, the
 * name large in Playfair Display, Inter for the rest, signature bottom-left,
 * QR code and number bottom-right, small grey disclaimer. Rendered on demand
 * and never stored (it carries the ID number).
 *
 * Fonts and the logo are read from the app folder (assets/fonts,
 * public/brand); next.config.ts traces them into the serverless function.
 */

const PAGE: [number, number] = [841.89, 595.28];
const MARGIN = 56;
const RED = rgb(0xe9 / 255, 0x29 / 255, 0x38 / 255);
const CHARCOAL = rgb(0x2e / 255, 0x30 / 255, 0x3b / 255);
const GREY = rgb(0x6c / 255, 0x75 / 255, 0x7d / 255);

export type CertificatePdfInput = {
  number: string;
  nameOnCertificate: string;
  courseTitle: string;
  issuedAt: Date;
  idType: "sa_id" | "passport" | null;
  idNumber: string | null;
  passportCountry: string | null;
  signatory: { name: string; title: string } | null;
  /** PNG bytes of the signature, if one is set. */
  signaturePng: Uint8Array | null;
  verifyUrl: string;
};

const root = () => process.cwd();
const asset = (...p: string[]) => readFile(path.join(root(), ...p));

let logoPng: Promise<Buffer> | undefined;
/** The horizontal logo as a PNG (pdf-lib can't draw SVG), made once per process. */
function logo(): Promise<Buffer> {
  logoPng ??= asset("public", "brand", "grithub-logo-horz.svg").then((svg) => sharp(svg, { density: 300 }).png().toBuffer());
  return logoPng;
}

/**
 * A font family as two TrueType files: basic Latin, and Latin Extended
 * (loaded only when a name needs it). Each is subset into the PDF.
 */
type FontPair = { latin: PDFFont; ext: () => Promise<PDFFont> };

type Run = { s: string; font: PDFFont };

/**
 * Split text into runs by font: basic Latin where it has the character,
 * otherwise Latin Extended (that file holds only the extra letters).
 */
async function runsOf(pair: FontPair, text: string): Promise<Run[]> {
  const latin = new Set(pair.latin.getCharacterSet());
  const out: Run[] = [];
  for (const ch of text) {
    const font = ch === " " || latin.has(ch.codePointAt(0)!) ? pair.latin : await pair.ext();
    const last = out.at(-1);
    if (last && last.font === font) last.s += ch;
    else out.push({ s: ch, font });
  }
  return out;
}

const widthOf = (runs: Run[], size: number) => runs.reduce((w, r) => w + r.font.widthOfTextAtSize(r.s, size), 0);

/** Draw one line; with `fitTo`, shrink it (down to `min`) until it fits that width. */
async function line(
  page: PDFPage,
  pair: FontPair,
  text: string,
  x: number,
  y: number,
  size: number,
  opts: { color?: ReturnType<typeof rgb>; fitTo?: number; min?: number } = {},
): Promise<void> {
  const runs = await runsOf(pair, text);
  let n = size;
  if (opts.fitTo) while (n > (opts.min ?? size) && widthOf(runs, n) > opts.fitTo) n -= 1;
  let cx = x;
  for (const r of runs) {
    page.drawText(r.s, { x: cx, y, font: r.font, size: n, color: opts.color ?? CHARCOAL });
    cx += r.font.widthOfTextAtSize(r.s, n);
  }
}

const dateText = (d: Date) =>
  new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" }).format(d);

export function idLine(input: Pick<CertificatePdfInput, "idType" | "idNumber" | "passportCountry">): string | null {
  if (!input.idType || !input.idNumber) return null;
  return input.idType === "sa_id"
    ? `ID ${input.idNumber}`
    : `Passport ${input.idNumber}${input.passportCountry ? ` (${countryName(input.passportCountry)})` : ""}`;
}

function drawQr(page: PDFPage, url: string, x: number, y: number, size: number) {
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const count = qr.modules.size;
  const cell = size / count;
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.modules.get(r, c)) page.drawRectangle({ x: x + c * cell, y: y + size - (r + 1) * cell, width: cell, height: cell, color: CHARCOAL });
    }
  }
}

export async function renderCertificatePdf(input: CertificatePdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${CERTIFICATE_BRAND.title}: ${input.courseTitle}`);
  doc.setAuthor(CERTIFICATE_BRAND.issuer);
  doc.setSubject(input.number);
  // Fixed dates, so the same certificate always renders the same file.
  doc.setCreationDate(input.issuedAt);
  doc.setModificationDate(input.issuedAt);

  const embed = async (file: string) => doc.embedFont(await asset("assets", "fonts", file), { subset: true });
  const pair = async (latin: string, ext: string): Promise<FontPair> => {
    let loaded: Promise<PDFFont> | undefined;
    return { latin: await embed(latin), ext: () => (loaded ??= embed(ext)) };
  };
  const inter = await pair("inter-latin-400-normal.ttf", "inter-latin-ext-400-normal.ttf");
  const interBold = await pair("inter-latin-600-normal.ttf", "inter-latin-ext-600-normal.ttf");
  const serif = await pair("playfair-display-latin-600-normal.ttf", "playfair-display-latin-ext-600-normal.ttf");

  const page = doc.addPage(PAGE);
  const [W, H] = PAGE;
  const width = W - 2 * MARGIN;

  // Logo and red rule.
  const logoImg = await doc.embedPng(await logo());
  const logoH = 52;
  const logoW = (logoImg.width / logoImg.height) * logoH;
  page.drawImage(logoImg, { x: MARGIN - 6, y: H - MARGIN - logoH, width: logoW, height: logoH });
  page.drawRectangle({ x: MARGIN, y: H - MARGIN - logoH - 22, width: 140, height: 3, color: RED });

  // Title, name, ID, course, date.
  let y = H - MARGIN - logoH - 70;
  const title = CERTIFICATE_BRAND.title.toUpperCase();
  await line(page, interBold, title, MARGIN, y, 13);

  y -= 70;
  await line(page, serif, input.nameOnCertificate, MARGIN, y, 40, { fitTo: width, min: 22 });

  const id = idLine(input);
  if (id) {
    y -= 26;
    await line(page, inter, id, MARGIN, y, 12, { color: GREY });
  }

  y -= 40;
  const completed = "has successfully completed";
  await line(page, inter, completed, MARGIN, y, 14);
  y -= 38;
  await line(page, serif, input.courseTitle, MARGIN, y, 26, { fitTo: width - 140, min: 14 });
  y -= 28;
  const date = dateText(input.issuedAt);
  await line(page, inter, date, MARGIN, y, 14);

  // Signature (bottom-left).
  const sigBase = MARGIN + 46;
  if (input.signaturePng) {
    const sig = await doc.embedPng(input.signaturePng);
    const ratio = sig.width / sig.height;
    let sh = 44;
    let sw = ratio * sh;
    if (sw > 200) {
      sw = 200;
      sh = sw / ratio;
    }
    page.drawImage(sig, { x: MARGIN, y: sigBase + 6, width: sw, height: sh });
  }
  page.drawLine({ start: { x: MARGIN, y: sigBase }, end: { x: MARGIN + 220, y: sigBase }, thickness: 0.75, color: GREY });
  if (input.signatory) {
    await line(page, interBold, input.signatory.name, MARGIN, sigBase - 14, 10);
    await line(page, inter, input.signatory.title, MARGIN, sigBase - 27, 9, { color: GREY });
  }

  // QR code and number (bottom-right).
  const qrSize = 92;
  const qrX = W - MARGIN - qrSize;
  const qrY = MARGIN + 30;
  drawQr(page, input.verifyUrl, qrX, qrY, qrSize);
  const numW = interBold.latin.widthOfTextAtSize(input.number, 10);
  await line(page, interBold, input.number, W - MARGIN - numW, qrY - 16, 10);
  const check = "Scan to check this certificate";
  await line(page, inter, check, W - MARGIN - inter.latin.widthOfTextAtSize(check, 7.5), qrY - 28, 7.5, { color: GREY });

  // Disclaimer.
  await line(page, inter, CERTIFICATE_BRAND.disclaimer, MARGIN, MARGIN - 18, 8, { color: GREY });

  return doc.save();
}
