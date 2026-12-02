import sys, time, cv2, numpy as np
from ultralytics import YOLO

yolo = YOLO("models/yolov10n-ktp.pt")
try:
    from paddleocr import PaddleOCR
    try:
        ocr = PaddleOCR(use_angle_cls=False, lang="en", show_log=False)
        mode = "2.x"
    except Exception:
        ocr = PaddleOCR(lang="en", use_doc_orientation_classify=False,
                        use_doc_unwarping=False, use_textline_orientation=False)
        mode = "3.x"
except Exception as e:
    print("GAGAL muat PaddleOCR:", e); sys.exit(1)
print("PaddleOCR mode", mode, flush=True)

for berkas in sys.argv[1:]:
    img = cv2.imread(berkas)
    r = yolo.predict(img, conf=0.8, iou=0.45, verbose=False)[0]
    if r.boxes is None or len(r.boxes) == 0:
        print(berkas, "tidak terdeteksi"); continue
    x1, y1, x2, y2 = r.boxes.xyxy.cpu().numpy()[int(np.argmax(r.boxes.conf.cpu().numpy()))].astype(int)
    crop = img[max(0,y1):y2, max(0,x1):x2]
    if crop.shape[1] > 1280:
        s = 1280 / crop.shape[1]
        crop = cv2.resize(crop, (1280, int(crop.shape[0]*s)), interpolation=cv2.INTER_AREA)
    t = time.time()
    if mode == "2.x":
        res = ocr.ocr(crop, cls=False)
        baris = [(l[0][0][1], l[0][0][0], l[1][0], l[1][1]) for l in (res[0] or [])]
    else:
        res = ocr.predict(crop)[0]
        baris = [(p[0][1], p[0][0], tx, sc) for p, tx, sc in zip(res["rec_polys"], res["rec_texts"], res["rec_scores"])]
    print(f"\n{berkas}  waktu OCR: {time.time()-t:.1f} dtk", flush=True)
    for y, x, tx, sc in sorted(baris):
        print(f"  y={y:5.0f} x={x:5.0f} skor={sc:.2f}  {tx!r}")
