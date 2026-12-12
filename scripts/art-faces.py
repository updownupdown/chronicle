"""Find the face in each card picture so thin card bands show it.

Writes `fy` (face centre, % from the top) into src/data/art-manifest.json for every
picture where OpenCV finds a face that fills a fair part of the frame. Pictures with no
clear face keep no `fy`, and the app falls back to a sensible default.

Run after a picture build:  python3 scripts/art-faces.py   (needs opencv-python-headless<5)
"""
import json
import os

import cv2

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(ROOT, 'src', 'data', 'art-manifest.json')
frontal = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
profile = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_profileface.xml')

# Checked by eye on Dec 12: these detections were wrong (objects, crowds, profiles), or the
# face sits where the detector missed it. Overrides win; skipped cards keep the default.
SKIP = set('''evt-hijra evt-human-genome inv-antikythera inv-braille inv-glass inv-papyrus
inv-penicillin inv-rocket inv-seismoscope inv-spinning-jenny inv-toothbrush inv-xrays plc-petra
inv-friction-match ppl-hokusai ppl-ibn-battuta ppl-euclid era-mongol ppl-mansa-musa ppl-franklin
era-roman-republic'''.split())
OVERRIDE = {'ppl-darwin': 25}

manifest = json.load(open(MANIFEST, encoding='utf-8'))
found = 0
for key, entry in manifest.items():
    entry.pop('fy', None)
    if key in OVERRIDE:
        entry['fy'] = OVERRIDE[key]
        found += 1
        continue
    if key in SKIP:
        continue
    img = cv2.imread(os.path.join(ROOT, 'public', entry.get('file', '')))
    if img is None:
        continue
    gray = cv2.equalizeHist(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY))
    h, w = gray.shape
    size = (int(h * 0.12),) * 2
    faces = list(frontal.detectMultiScale(gray, 1.1, 6, minSize=size))
    faces += list(profile.detectMultiScale(gray, 1.1, 6, minSize=size))
    flipped = cv2.flip(gray, 1)
    faces += [(w - x - fw, y, fw, fh) for (x, y, fw, fh) in profile.detectMultiScale(flipped, 1.1, 6, minSize=size)]
    if not faces:
        continue
    x, y, fw, fh = max(faces, key=lambda f: f[2] * f[3])
    entry['fy'] = round((y + fh / 2) / h * 100)
    found += 1

with open(MANIFEST, 'w', encoding='utf-8') as f:
    json.dump(manifest, f, ensure_ascii=False, indent=2)
    f.write('\n')
print(f'faces found in {found} of {len(manifest)} pictures')
