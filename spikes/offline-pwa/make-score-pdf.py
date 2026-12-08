# Writes public/scores/jbig2-jpx.pdf: one page with a JBIG2 image (top) and a JPEG 2000 image (bottom),
# the two image codecs that PDF.js decodes with WebAssembly. The images are drawn here, so the spike needs
# no copyrighted score. Run it with Pillow: uv run --with pillow make-score-pdf.py
import io
import struct
from pathlib import Path

from PIL import Image, ImageDraw

W1, H1 = 800, 200
# Ink is 1: with it, PDF.js paints the staff black on white.
staff = Image.new("1", (W1, H1), 0)
draw = ImageDraw.Draw(staff)
for i in range(5):  # five staff lines
    y = 40 + i * 30
    draw.rectangle([20, y, W1 - 20, y + 3], fill=1)
for x in range(100, W1 - 50, 120):  # note heads
    draw.ellipse([x, 85, x + 36, 113], fill=1)

# libtiff's Group 4 (T.6) coding is the MMR coding that a JBIG2 generic region can use.
tiff = io.BytesIO()
staff.save(tiff, "TIFF", compression="group4", tiffinfo={278: H1})  # one strip
parsed = Image.open(io.BytesIO(tiff.getvalue()))
offset, length = parsed.tag_v2[273][0], parsed.tag_v2[279][0]
mmr = tiff.getvalue()[offset : offset + length]


def segment(number, kind, data):
    # Segment header: number, type, no referred-to segments, page 1, data length.
    return struct.pack(">IBBBI", number, kind, 0, 1, len(data)) + data


page_info = struct.pack(">IIIIBH", W1, H1, 0, 0, 0, 0)
region = struct.pack(">IIIIB", W1, H1, 0, 0, 0) + bytes([1]) + mmr  # generic region flags: MMR = 1
jbig2 = segment(0, 48, page_info) + segment(1, 39, region) + segment(2, 49, b"")

W2, H2 = 300, 200
colors = Image.new("RGB", (W2, H2))
colors.putdata([(255 * x // W2, 64, 255 - 255 * y // H2) for y in range(H2) for x in range(W2)])
jpx = io.BytesIO()
colors.save(jpx, "JPEG2000", irreversible=True, quality_mode="rates", quality_layers=[20])
jpx = jpx.getvalue()

content = b"q 500 0 0 125 50 650 cm /Jbig2 Do Q q 300 0 0 200 150 350 cm /Jpx Do Q"
objects = [
    b"<< /Type /Catalog /Pages 2 0 R >>",
    b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R"
    b" /Resources << /XObject << /Jbig2 5 0 R /Jpx 6 0 R >> >> >>",
    b"<< /Length %d >>\nstream\n%s\nendstream" % (len(content), content),
    b"<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceGray /BitsPerComponent 1"
    b" /Filter /JBIG2Decode /Length %d >>\nstream\n%s\nendstream" % (W1, H1, len(jbig2), jbig2),
    b"<< /Type /XObject /Subtype /Image /Width %d /Height %d /Filter /JPXDecode /Length %d >>\nstream\n%s\nendstream"
    % (W2, H2, len(jpx), jpx),
]
pdf = bytearray(b"%PDF-1.7\n")
offsets = []
for number, body in enumerate(objects, start=1):
    offsets.append(len(pdf))
    pdf += b"%d 0 obj\n%s\nendobj\n" % (number, body)
xref = len(pdf)
pdf += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
pdf += b"".join(b"%010d 00000 n \n" % o for o in offsets)
pdf += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref)
Path("public/scores").mkdir(parents=True, exist_ok=True)
Path("public/scores/jbig2-jpx.pdf").write_bytes(pdf)
print(f"jbig2-jpx.pdf: {len(pdf)} bytes, JBIG2 {len(jbig2)} bytes, JPEG 2000 {len(jpx)} bytes")
