"""Generates the small sample files used by the unit and browser tests.

Run from the project root:  python3 scripts/make-fixtures.py
Needs Pillow, pillow-heif and python-docx. Every value here is synthetic.
"""
import io
import os
import zlib
import struct

from PIL import Image, ImageDraw
from PIL.TiffImagePlugin import IFDRational
import pillow_heif
import docx

OUT = os.path.join(os.path.dirname(__file__), '..', 'tests', 'fixtures')
os.makedirs(OUT, exist_ok=True)

XMP = (b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
       b'<rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Sample Author</dc:creator>'
       b'</rdf:Description></rdf:RDF></x:xmpmeta>')


def scene(w, h, seed=0):
    """A recognisable picture: sky, hill, sun, and a corner marker to check rotation."""
    img = Image.new('RGB', (w, h), (180, 210, 235))
    d = ImageDraw.Draw(img)
    d.polygon([(0, h), (w * 0.35, h * 0.45), (w * 0.7, h * 0.7), (w, h * 0.5), (w, h)], fill=(70, 120, 80))
    d.ellipse([w * 0.7, h * 0.1, w * 0.85, h * 0.1 + w * 0.15], fill=(240, 200, 80))
    d.rectangle([0, 0, w * 0.12, h * 0.12], fill=(200, 40, 40))  # red marker in the top-left
    for i in range(0, w, 7):
        d.line([(i, h * 0.85), (i + 3, h)], fill=(50 + (i * 13 + seed) % 60, 100, 60))
    return img


def gps_exif(orientation=1):
    exif = Image.Exif()
    exif[0x010F] = 'SampleCam'          # Make
    exif[0x0110] = 'Model 7'            # Model
    exif[0x0131] = 'Sample Editor 2.1'  # Software
    exif[0x013B] = 'Sample Author'      # Artist
    exif[0x0112] = orientation
    exif_ifd = exif.get_ifd(0x8769)
    exif_ifd[0x9003] = '2024:05:17 09:41:00'  # DateTimeOriginal
    gps = exif.get_ifd(0x8825)
    gps[1] = 'N'
    gps[2] = (IFDRational(48, 1), IFDRational(51, 1), IFDRational(2988, 100))
    gps[3] = 'E'
    gps[4] = (IFDRational(2, 1), IFDRational(17, 1), IFDRational(4020, 100))
    return exif


def add_com_segment(jpeg_bytes, text):
    seg = b'\xff\xfe' + struct.pack('>H', len(text) + 2) + text
    return jpeg_bytes[:2] + seg + jpeg_bytes[2:]


def png_with_text(img):
    buf = io.BytesIO()
    from PIL import PngImagePlugin
    info = PngImagePlugin.PngInfo()
    info.add_text('Author', 'Sample Author')
    info.add_text('Comment', 'Shot at the sample location')
    info.add_itxt('Description', 'International text chunk')
    img.save(buf, 'PNG', pnginfo=info, exif=gps_exif())
    data = buf.getvalue()
    # Add a tIME chunk right before IEND.
    body = struct.pack('>HBBBBB', 2024, 5, 17, 9, 41, 0)
    chunk = struct.pack('>I', len(body)) + b'tIME' + body + struct.pack('>I', zlib.crc32(b'tIME' + body) & 0xffffffff)
    iend = data.rfind(b'IEND') - 4
    return data[:iend] + chunk + data[iend:]


def write(name, data):
    with open(os.path.join(OUT, name), 'wb') as f:
        f.write(data)
    print(f'{name}: {len(data)} bytes')


# JPG with GPS, camera details, XMP and a comment, upright.
buf = io.BytesIO()
scene(640, 420).save(buf, 'JPEG', quality=88, exif=gps_exif(1), xmp=XMP)
write('photo-gps.jpg', add_com_segment(buf.getvalue(), b'Sample comment'))

# JPG stored sideways with orientation 6 (rotate 90° clockwise to display).
# Stored as 300x480 so it displays as 480x300.
buf = io.BytesIO()
scene(480, 300).transpose(Image.Transpose.ROTATE_90).save(buf, 'JPEG', quality=88, exif=gps_exif(6))
write('photo-rotated.jpg', buf.getvalue())

# Large JPG for compression tests (noisy, so it doesn't compress too well).
big = scene(2400, 1600, seed=5)
noise = Image.effect_noise((2400, 1600), 40).convert('RGB')
big = Image.blend(big, noise, 0.25)
buf = io.BytesIO()
big.save(buf, 'JPEG', quality=95, exif=gps_exif(1))
write('large.jpg', buf.getvalue())

# PNG with text and EXIF chunks and transparency.
rgba = scene(320, 200).convert('RGBA')
ImageDraw.Draw(rgba).ellipse([20, 20, 120, 120], fill=(0, 0, 0, 0))
write('graphic-text.png', png_with_text(rgba))

# WebP with EXIF and XMP.
buf = io.BytesIO()
scene(400, 260).save(buf, 'WEBP', quality=85, exif=gps_exif(1).tobytes(), xmp=XMP)
write('photo-exif.webp', buf.getvalue())

# HEIC like an iPhone photo.
pillow_heif.register_heif_opener()
buf = io.BytesIO()
scene(600, 400).save(buf, 'HEIF', quality=80)
write('photo.heic', buf.getvalue())

# A small GIF.
buf = io.BytesIO()
scene(160, 100).convert('P').save(buf, 'GIF')
write('small.gif', buf.getvalue())

# PDFs: 5 pages and 2 pages, each page with a large page number.
def make_pdf(pages, label, size=(595, 842)):
    frames = []
    for n in range(1, pages + 1):
        im = Image.new('RGB', size, 'white')
        d = ImageDraw.Draw(im)
        d.rectangle([40, 40, size[0] - 40, size[1] - 40], outline=(20, 40, 30), width=4)
        d.text((80, 80), f'{label} page {n}', fill=(20, 40, 30))
        d.ellipse([size[0] / 2 - 60 * n / 2, 300, size[0] / 2 + 60 * n / 2, 300 + 60 * n], fill=(36, 87, 197))
        frames.append(im)
    buf = io.BytesIO()
    frames[0].save(buf, 'PDF', save_all=True, append_images=frames[1:], resolution=72)
    return buf.getvalue()

write('five-pages.pdf', make_pdf(5, 'Five'))
write('two-pages.pdf', make_pdf(2, 'Two', size=(842, 595)))

# Word document with headings, a list, a table, bold text and an image.
document = docx.Document()
document.add_heading('Quarterly field notes', level=1)
p = document.add_paragraph('Survey teams covered ')
p.add_run('three valleys').bold = True
p.add_run(' this quarter.')
document.add_heading('Sites', level=2)
for item in ['North ridge', 'Lake basin', 'South pass']:
    document.add_paragraph(item, style='List Bullet')
table = document.add_table(rows=2, cols=2)
table.cell(0, 0).text = 'Site'
table.cell(0, 1).text = 'Elevation'
table.cell(1, 0).text = 'North ridge'
table.cell(1, 1).text = '1,240 m'
img_buf = io.BytesIO()
scene(200, 120).save(img_buf, 'PNG')
img_buf.seek(0)
document.add_picture(img_buf)
document.add_paragraph('End of notes.')
buf = io.BytesIO()
document.save(buf)
write('notes.docx', buf.getvalue())
