#!/usr/bin/env python3
"""Erzeugt das Beispiel-PDF für Tests und Screenshots (Spec 0026).

Zwei Seiten A4, dazu drei eingebettete Dateien: die XML einer E-Rechnung und ein Skript im
Verzeichnis des Dokuments, ein zweites PDF als Anhang an Seite 2. Ohne weitere Pakete und
ohne Zeitstempel, damit derselbe Aufruf immer dieselbe Datei ergibt.

    python3 scripts/example-pdf.py
"""

import zlib
from pathlib import Path

TARGET = Path(__file__).parent.parent / "ui/src/lib/bridge/example.pdf"

XML = """<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100">
  <rsm:ExchangedDocumentContext>
    <ram:GuidelineSpecifiedDocumentContextParameter>
      <ram:ID>urn:cen.eu:en16931:2017</ram:ID>
    </ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>2026-0815</ram:ID>
    <ram:TypeCode>380</ram:TypeCode>
  </rsm:ExchangedDocument>
</rsm:CrossIndustryInvoice>
"""

XMP = """<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>3</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>
</rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>"""


class Pdf:
    def __init__(self):
        self.objects = []

    def add(self, body):
        self.objects.append(body if isinstance(body, bytes) else body.encode("cp1252"))
        return len(self.objects)

    def stream(self, entries, data, packed=True):
        if packed:
            data, entries = zlib.compress(data, 9), entries + " /Filter /FlateDecode"
        head = f"<< {entries} /Length {len(data)} >>\nstream\n".encode("cp1252")
        return self.add(head + data + b"\nendstream")

    def file(self, name, media, data, relation, description):
        kind = media.replace("/", "#2F")
        held = self.stream(
            f"/Type /EmbeddedFile /Subtype /{kind} /Params << /Size {len(data)} >>", data
        )
        return self.add(
            f"<< /Type /Filespec /F ({name}) /UF ({name}) /EF << /F {held} 0 R /UF {held} 0 R >>"
            f" /AFRelationship /{relation} /Desc ({description}) >>"
        )

    def write(self, root):
        out = b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n"
        places = []
        for number, body in enumerate(self.objects, 1):
            places.append(len(out))
            out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
        start = len(out)
        out += f"xref\n0 {len(places) + 1}\n0000000000 65535 f \n".encode()
        out += b"".join(f"{place:010} 00000 n \n".encode() for place in places)
        out += (
            f"trailer\n<< /Size {len(places) + 1} /Root {root} 0 R >>\n"
            f"startxref\n{start}\n%%EOF\n"
        ).encode()
        return out


def text(x, y, size, words, bold=False):
    words = words.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    return f"BT /{'B' if bold else 'R'} {size} Tf {x} {y} Td ({words}) Tj ET\n"


def page(content, pages, fonts, pdf, notes=""):
    drawn = pdf.stream("", content.encode("cp1252"))
    return pdf.add(
        f"<< /Type /Page /Parent {pages} 0 R /MediaBox [0 0 595 842] /Contents {drawn} 0 R"
        f" /Resources << /Font << {fonts} >> >> {notes} >>"
    )


def fonts_of(pdf):
    regular, bold = (
        pdf.add(
            f"<< /Type /Font /Subtype /Type1 /BaseFont /{name} /Encoding /WinAnsiEncoding >>"
        )
        for name in ("Helvetica", "Helvetica-Bold")
    )
    return f"/R {regular} 0 R /B {bold} 0 R"


def work_sheet():
    """Das eingebettete zweite PDF."""
    pdf = Pdf()
    pages = pdf.add("")
    content = text(60, 760, 22, "Leistungsnachweis", True) + text(60, 728, 12, "Dezember 2026")
    only = page(content, pages, fonts_of(pdf), pdf)
    pdf.objects[pages - 1] = f"<< /Type /Pages /Kids [{only} 0 R] /Count 1 >>".encode()
    return pdf.write(pdf.add(f"<< /Type /Catalog /Pages {pages} 0 R >>"))


def invoice():
    pdf = Pdf()
    pages = pdf.add("")
    fonts = fonts_of(pdf)

    first = "1 0.18 0.53 rg 435 770 100 22 re f 0 g\n"
    first += text(60, 770, 24, "Rechnung 2026-0815", True)
    first += text(60, 738, 11, "Beispiel GmbH, Musterstraße 1, 12345 Musterstadt")
    first += text(60, 690, 11, "Leistung", True) + text(460, 690, 11, "Betrag", True)
    first += "0.7 G 60 682 m 535 682 l S\n"
    for row, (what, cost) in enumerate(
        [("Entwicklung", "1.200,00 €"), ("Beratung", "300,00 €"), ("Betrieb", "80,00 €")]
    ):
        first += text(60, 660 - row * 24, 11, what) + text(460, 660 - row * 24, 11, cost)
    first += "60 598 m 535 598 l S\n"
    first += text(60, 576, 12, "Summe", True) + text(460, 576, 12, "1.580,00 €", True)
    first += "0.1 0.3 0.8 rg " + text(60, 120, 10, "www.example.org") + "0 g\n"
    link = pdf.add(
        "<< /Type /Annot /Subtype /Link /Rect [58 116 145 132] /Border [0 0 0]"
        " /A << /S /URI /URI (https://www.example.org/) >> >>"
    )
    one = page(first, pages, fonts, pdf, f"/Annots [{link} 0 R]")

    second = text(60, 770, 18, "Bedingungen", True)
    second += text(60, 738, 11, "Zahlbar innerhalb von 14 Tagen ohne Abzug.")
    second += text(60, 716, 11, "Der Leistungsnachweis hängt an dieser Seite.")
    sheet = pdf.file(
        "leistungsnachweis.pdf", "application/pdf", work_sheet(), "Supplement", "Leistungsnachweis"
    )
    note = pdf.add(
        f"<< /Type /Annot /Subtype /FileAttachment /Rect [60 680 74 700] /FS {sheet} 0 R >>"
    )
    two = page(second, pages, fonts, pdf, f"/Annots [{note} 0 R]")

    xml = pdf.file("factur-x.xml", "text/xml", XML.encode(), "Alternative", "Rechnungsdaten")
    script = pdf.file(
        "pruefen.sh", "text/x-shellscript", b"#!/bin/sh\necho geprueft\n", "Unspecified", ""
    )
    meta = pdf.stream("/Type /Metadata /Subtype /XML", XMP.encode(), packed=False)
    pdf.objects[pages - 1] = f"<< /Type /Pages /Kids [{one} 0 R {two} 0 R] /Count 2 >>".encode()
    return pdf.write(
        pdf.add(
            f"<< /Type /Catalog /Pages {pages} 0 R /Metadata {meta} 0 R /AF [{xml} 0 R]"
            f" /Names << /EmbeddedFiles << /Names [(factur-x.xml) {xml} 0 R"
            f" (pruefen.sh) {script} 0 R] >> >> >>"
        )
    )


if __name__ == "__main__":
    TARGET.write_bytes(invoice())
    print(f"{TARGET}: {TARGET.stat().st_size} Bytes")
