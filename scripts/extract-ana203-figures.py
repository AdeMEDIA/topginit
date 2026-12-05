"""Extract source figures to a private, reviewable ANA 203 release folder."""
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path

from PIL import Image, ImageOps
from pypdf import PdfReader
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

ROOT = Path(__file__).resolve().parents[1] / 'artifacts' / 'qa' / 'ana203'
SOURCES = {
    'HISTOLOGY OF CELL.pdf': ('cell', 'Histology of Cell'),
    'EPITHELIAL TISSUE.pdf': ('epithelium', 'Epithelial Tissue'),
    'CONNECTIVE TISSUE.pptx': ('connective', 'Connective Tissue'),
    'HISTOLOGY OF BONE.pptx': ('bone', 'Histology of Bone'),
    '_.HISTOLOGY OF MUSCLE TISSUE (1).pptx': ('muscle', 'Muscle Tissue'),
    'NERVE HISTOLOGY.pdf': ('nervous', 'Nerve Histology'),
    'Intro of Nervous system 2.pdf': ('nervous', 'Introduction to the Nervous System'),
    'FUOYE HISTOLOGY.pdf': (None, 'FUOYE Histology'),
}


def general_topic(page):
    if page <= 10:
        return ('cell', 'connective', 'connective', 'connective', 'muscle', 'nervous', 'epithelium', 'epithelium', 'epithelium', 'epithelium')[page - 1]
    if page <= 23:
        return 'respiratory'
    if page <= 32:
        return 'bone'
    if page <= 46:
        return 'digestive'
    if page <= 59:
        return 'liver'
    return 'renal'


def slide_pictures(shapes):
    for shape in shapes:
        if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
            yield from slide_pictures(shape.shapes)
        elif shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
            yield shape.image.blob


def encode(blob):
    with Image.open(BytesIO(blob)) as original:
        image = ImageOps.exif_transpose(original).convert('RGBA')
        if min(image.size) < 45 or max(image.size) < 100:
            return None
        image.thumbnail((1150, 1150), Image.Resampling.LANCZOS)
        canvas = Image.new('RGB', image.size, 'white')
        canvas.paste(image, mask=image.getchannel('A'))
        for quality in (81, 72, 62, 52):
            output = BytesIO()
            canvas.save(output, 'JPEG', quality=quality, optimize=True)
            if output.tell() < 175_000:
                return output.getvalue()
    raise ValueError('Figure exceeds the database size cap after compression.')


folder = ROOT / 'figures'
folder.mkdir(exist_ok=True)
seen = set()
manifest = []
omitted = []
for name, (default_topic, title) in SOURCES.items():
    file = ROOT / 'sources' / name
    if file.suffix == '.pdf':
        pages = ((page.images, 'page') for page in PdfReader(file).pages)
    else:
        pages = ((slide_pictures(slide.shapes), 'slide') for slide in Presentation(file).slides)
    for page_number, (items, unit) in enumerate(pages, 1):
        topic = default_topic or general_topic(page_number)
        for index, item in enumerate(items, 1):
            if title == 'Introduction to the Nervous System' and 4 <= page_number <= 9:
                continue  # Photographs of text-only lecture slides.
            if title == 'FUOYE Histology' and ((page_number == 4 and index in (1, 5, 6, 7, 8)) or (page_number == 64 and index in (3, 4, 5))):
                continue  # Stray labels and template text exported as separate images.
            figure_topic = 'respiratory' if title == 'FUOYE Histology' and page_number == 24 else topic
            try:
                jpeg = encode(item.data if unit == 'page' else item)
            except (OSError, ValueError) as error:
                omitted.append([title, page_number, index, str(error)])
                continue
            if jpeg is None:
                continue
            digest = sha256(jpeg).hexdigest()
            if (figure_topic, digest) in seen:
                continue
            seen.add((figure_topic, digest))
            path = f'{figure_topic}-{len(manifest) + 1:03}.jpg'
            (folder / path).write_bytes(jpeg)
            manifest.append({'topicId': figure_topic, 'file': path, 'caption': f'{title}, {unit} {page_number} · image {index}'})

(folder / 'manifest.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding='utf-8')
(folder / 'omitted.json').write_text(json.dumps(omitted, indent=2), encoding='utf-8')
print(f'Extracted {len(manifest)} figures. {len(omitted)} unsupported assets logged.')
