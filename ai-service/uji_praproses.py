import sys, cv2, numpy as np, easyocr
from ultralytics import YOLO
yolo = YOLO("models/yolov10n-ktp.pt")
rd = easyocr.Reader(['id','en'], gpu=False, verbose=False)

def crop_ktp(path):
    img = cv2.imread(path)
    r = yolo.predict(img, conf=0.8, iou=0.45, verbose=False)[0]
    if r.boxes is None or len(r.boxes)==0: return None
    i = int(np.argmax(r.boxes.conf.cpu().numpy()))
    x1,y1,x2,y2 = r.boxes.xyxy.cpu().numpy()[i].astype(int)
    return img[max(0,y1):y2, max(0,x1):x2]

def pra(img):
    h,w = img.shape[:2]
    img = cv2.resize(img,(w*2,h*2),interpolation=cv2.INTER_CUBIC)
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l,a,b = cv2.split(lab)
    l = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8,8)).apply(l)
    img = cv2.cvtColor(cv2.merge((l,a,b)), cv2.COLOR_LAB2BGR)
    tajam = cv2.filter2D(img,-1,np.array([[0,-1,0],[-1,5,-1],[0,-1,0]]))
    return tajam

for path in sys.argv[1:]:
    crop = crop_ktp(path)
    if crop is None: print(path,"tidak terdeteksi"); continue
    p = pra(crop)
    print("\n==== ", path.split("/")[-1], " ====")
    # NIK: allowlist angka pada gambar praproses
    nik_hasil = rd.readtext(p, detail=1, paragraph=False, allowlist="0123456789")
    nik_cand = sorted([(min(x[1] for x in b[0]), b[1]) for b in nik_hasil if len(b[1].replace(" ",""))>=8])
    print("  NIK (allowlist angka):", [c[1] for c in nik_cand][:3])
    # Nama: allowlist huruf pada gambar praproses
    nm = rd.readtext(p, detail=1, paragraph=False, allowlist="ABCDEFGHIJKLMNOPQRSTUVWXYZ .'-")
    print("  Teks huruf teratas:", [b[1] for b in nm if len(b[1].strip())>=4][:6])
