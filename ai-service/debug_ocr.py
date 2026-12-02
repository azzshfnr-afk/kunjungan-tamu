"""Baca gambar KTP, jalankan YOLO + EasyOCR, tampilkan semua teks mentah."""
import sys, cv2, numpy as np
from pathlib import Path
from ultralytics import YOLO
import easyocr

print("Memuat model…")
model = YOLO("./models/yolov10n-ktp.pt")
ocr = easyocr.Reader(['id', 'en'], gpu=False, verbose=False)
print("OK")

for berkas in sys.argv[1:]:
    p = Path(berkas)
    print(f"\n{'='*70}\n{p.name}\n{'='*70}")
    img = cv2.imread(str(p))
    if img is None:
        print("  BACA GAMBAR GAGAL"); continue

    res = model.predict(img, conf=0.80, imgsz=640, verbose=False)[0]
    if res.boxes is None or len(res.boxes) == 0:
        print("  YOLO: KTP TIDAK TERDETEKSI"); continue

    idx = int(np.argmax(res.boxes.conf.cpu().numpy()))
    x1,y1,x2,y2 = res.boxes.xyxy.cpu().numpy()[idx].astype(int)
    crop = img[y1:y2, x1:x2]
    print(f"  YOLO crop: {crop.shape}, skor deteksi: {float(res.boxes.conf[idx]):.3f}")

    if crop.shape[1] > 1280:
        skala = 1280 / crop.shape[1]
        crop = cv2.resize(crop, (1280, int(crop.shape[0]*skala)), interpolation=cv2.INTER_AREA)

    hasil = ocr.readtext(crop, detail=1, paragraph=False)
    hasil_urut = sorted(hasil, key=lambda h: sum(p[1] for p in h[0]) / 4)

    print(f"  EasyOCR {len(hasil_urut)} baris (urut atas-bawah):")
    for i, (bbox, teks, skor) in enumerate(hasil_urut):
        y = int(sum(p[1] for p in bbox) / 4)
        x = int(sum(p[0] for p in bbox) / 4)
        print(f"    [{i:2d}] y={y:4d} x={x:4d} skor={skor:.2f}  {teks!r}")
