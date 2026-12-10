import QRCode from "qrcode";
import styles from "../learn/learn.module.css";

/**
 * "Or scan to add photos from your phone" (design.md §14, 2026-12-10): a QR
 * code of the brief page's own address. The phone signs in as usual and
 * lands on the same brief; nothing secret is in the code. Server-rendered
 * SVG, one path, no image request.
 */
export function PhoneQr({ url }: { url: string }) {
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const quiet = 2;
  let d = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (qr.modules.get(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  }
  return (
    <figure className={styles.qrFigure}>
      <svg viewBox={`0 0 ${n + quiet * 2} ${n + quiet * 2}`} className={styles.qrCode} role="img" aria-label="QR code for this task's page" shapeRendering="crispEdges">
        <rect width="100%" height="100%" fill="#fff" />
        <path d={d} fill="#000" />
      </svg>
      <figcaption className={styles.hint}>Or scan to add photos from your phone. Sign in on your phone, then use Take photo.</figcaption>
    </figure>
  );
}
