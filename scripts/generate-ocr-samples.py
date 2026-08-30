from pathlib import Path
from subprocess import run
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

root = Path(__file__).resolve().parents[1] / "src" / "fixtures" / "demo-documents"
root.mkdir(parents=True, exist_ok=True)
pdf = root / "synthetic-msme-invoice.pdf"
png = root / "synthetic-msme-invoice.png"
c = canvas.Canvas(str(pdf), pagesize=A4)
c.setFillColor(HexColor("#12345a")); c.setFont("Helvetica-Bold", 20); c.drawString(52, 790, "SYNTHETIC DEMO DOCUMENT - TAX INVOICE")
c.setFillColor(HexColor("#222222")); c.setFont("Helvetica", 11)
lines = ["Supplier: Bhilai Fabrications (Synthetic demo supplier)", "Invoice No: INV-2048", "Invoice Date: 15/08/2026", "GSTIN: 22AAAAA0000A1Z5", "HSN: 7307", "Commodity: Machined steel flanges", "Net Weight: 1250 kg", "Packages: 12", "Total Invoice Value: INR 56800", "Vehicle: CG 04 LM 2207", "Origin: Bhilai steel cluster", "Destination: Bhandara industrial estate"]
for index, line in enumerate(lines): c.drawString(62, 735 - index * 36, line)
c.setFont("Helvetica-Oblique", 9); c.drawString(52, 70, "Synthetic demo document only. Not a tax invoice or government-verified record.")
c.save()
run(["pdftoppm", "-f", "1", "-l", "1", "-singlefile", "-png", "-r", "160", str(pdf), str(png.with_suffix(""))], check=True)
