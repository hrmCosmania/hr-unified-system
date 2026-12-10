/* ย่อรูปก่อนอัปโหลด: ด้านยาวสุด 1600 px, JPEG คุณภาพ 0.8 (รูปจากมือถือ 4–8 MB เหลือราว 200–500 KB) — อ่านตัวอักษรในใบรับรองแพทย์ได้ */
export const MAX_PHOTOS = 3;

export async function compressImage(file: File, maxSide = 1600, quality = 0.8): Promise<Blob> {
  if (!/^image\//.test(file.type)) throw new Error("เลือกได้เฉพาะไฟล์รูปภาพ");
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bmp) throw new Error("เปิดรูปนี้ไม่ได้ ลองรูปอื่น (JPG / PNG)");
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d");
  if (!g) throw new Error("ย่อรูปไม่ได้");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);   // PNG โปร่งใส → พื้นขาว
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", quality));
  if (!blob) throw new Error("ย่อรูปไม่ได้");
  return blob;
}
