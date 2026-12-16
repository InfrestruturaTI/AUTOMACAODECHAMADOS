# -*- coding: utf-8 -*-
"""Gera o PDF da contagem de tablets por loja (sem dependencia externa)."""
import os
import sys

DADOS = [
    # loja, sigla, quantidade, data da ultima contagem, grupo de origem, obs
    ("Caminito Aguas Claras",      "CP AC",  84, "23/09/2026", "CP/NZ AC - CAIXA, CANCELAMENTOS E DESCONTOS", ""),
    ("Caminito Asa Norte",         "CP ASN", 61, "15/09/2026", "CP ASN - CAIXA, CANCELAMENTOS E DESCONTOS", ""),
    ("Caminito Asa Sul",           "CP AS",  57, "23/09/2026", "CP ASS - CAIXA, CANCELAMENTOS E DESCONTOS", ""),
    ("Caminito SIG (Sudoeste)",    "CP SIG", 26, "16/09/2026", "CP/NZ SIG - CAIXA, CANCELAMENTOS E DESCONTOS", ""),
    ("Nazo Aguas Claras",          "NZ AC",  43, "23/09/2026", "CP/NZ AC - CAIXA, CANCELAMENTOS E DESCONTOS", ""),
    ("Nazo Asa Sul",               "NZ AS",  39, "20/09/2026", "NAZO ASS - CAIXA, CANCELAMENTOS E DESCONTOS", ""),
    ("Nazo Goiania",               "NZ GO",  59, "23/09/2026", "NAZO GYN - CAIXA, CANCELAMENTOS E DESCONTOS", "+1 do som, +1 suflex (fora do total)"),
    ("Nazo SIG (Sudoeste)",        "NZ SG",  24, "17/09/2026", "CP/NZ SIG - CAIXA, CANCELAMENTOS E DESCONTOS", ""),
    ("Fosters Aguas Claras",       "FB03",   10, "15/09/2026", "FB03 - OPERACIONAL FB AGUAS CLARAS", ""),
]

SEM_DADO = [
    ("Boteco Caju Limao Asa Norte", "CJ ASN"),
    ("Boteco Caju Limao SIG",       "CJ SIG"),
    ("Boteco Caju Limao Itaim SP",  "CJ ITAIM"),
    ("Responsa",                    "RESPONSA"),
    ("Fosters Asa Sul",             "FB01"),
    ("Fosters Bosque",              "FB02"),
    ("Fosters Sudoeste",            "FB04"),
    ("Fosters Asa Norte",           "FB05"),
]

W, H = 595.28, 841.89  # A4 retrato


def esc(s):
    return s.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")


class Page:
    def __init__(self):
        self.ops = []

    def text(self, x, y, s, size=10, font="F1", gray=None):
        g = "" if gray is None else "%.2f %.2f %.2f rg\n" % (gray, gray, gray)
        reset = "" if gray is None else "0 0 0 rg\n"
        self.ops.append("%sBT /%s %g Tf 1 0 0 1 %g %g Tm (%s) Tj ET\n%s" % (g, font, size, x, y, esc(s), reset))

    def line(self, x1, y1, x2, y2, w=0.5, gray=0.7):
        self.ops.append("%.2f %.2f %.2f RG %g w %g %g m %g %g l S\n" % (gray, gray, gray, w, x1, y1, x2, y2))

    def rect(self, x, y, w, h, gray=0.93):
        self.ops.append("%.2f %.2f %.2f rg %g %g %g %g re f 0 0 0 rg\n" % (gray, gray, gray, x, y, w, h))

    def stream(self):
        return "".join(self.ops).encode("cp1252", "replace")


def build(pages, path):
    objs = []
    n_pages = len(pages)
    font_regular = 3 + n_pages * 2
    font_bold = font_regular + 1

    kids = " ".join("%d 0 R" % (3 + i * 2) for i in range(n_pages))
    objs.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objs.append(("<< /Type /Pages /Kids [%s] /Count %d >>" % (kids, n_pages)).encode())
    for i, pg in enumerate(pages):
        content_no = 4 + i * 2
        objs.append((
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %g %g] "
            "/Resources << /Font << /F1 %d 0 R /F2 %d 0 R >> >> /Contents %d 0 R >>"
            % (W, H, font_regular, font_bold, content_no)
        ).encode())
        data = pg.stream()
        objs.append(b"<< /Length %d >>\nstream\n" % len(data) + data + b"\nendstream")
    objs.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
    objs.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")

    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, body in enumerate(objs, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n" % (len(objs) + 1)
    out += b"0000000000 65535 f \n"
    for off in offsets:
        out += b"%010d 00000 n \n" % off
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    with open(path, "wb") as f:
        f.write(out)
    return len(out)


def consolidado(path):
    p = Page()
    y = H - 60
    p.text(50, y, "Contagem de Tablets por Loja", 20, "F2")
    y -= 20
    p.text(50, y, "Grupo CajuPAR  -  TI & Infra", 11, "F1", gray=0.4)
    y -= 14
    p.text(50, y, "Extraido das mensagens dos grupos de WhatsApp (caixa / operacional / suporte TI).", 9, "F1", gray=0.4)
    y -= 12
    p.text(50, y, "Emitido em 23/09/2026.", 9, "F1", gray=0.4)

    y -= 30
    p.rect(50, y - 6, W - 100, 22)
    p.text(58, y, "Loja", 10, "F2")
    p.text(250, y, "Sigla", 10, "F2")
    p.text(320, y, "Tablets", 10, "F2")
    p.text(390, y, "Ultima contagem", 10, "F2")
    y -= 24

    total = 0
    for loja, sigla, qtd, data, _grupo, obs in DADOS:
        p.text(58, y, loja, 10)
        p.text(250, y, sigla, 10)
        p.text(334, y, str(qtd), 10, "F2")
        p.text(390, y, data, 10)
        y -= 15
        if obs:
            p.text(58, y, "   obs: " + obs, 8, "F1", gray=0.45)
            y -= 13
        p.line(50, y + 5, W - 50, y + 5, 0.3, 0.85)
        y -= 4
        total += qtd

    y -= 6
    p.rect(50, y - 6, W - 100, 22, 0.88)
    p.text(58, y, "TOTAL (%d lojas com contagem)" % len(DADOS), 11, "F2")
    p.text(334, y, str(total), 11, "F2")

    y -= 45
    p.text(50, y, "Lojas sem contagem registrada nos grupos", 12, "F2")
    y -= 8
    p.line(50, y, W - 50, y, 0.5, 0.7)
    y -= 16
    for loja, sigla in SEM_DADO:
        p.text(58, y, "-  %s  (%s)" % (loja, sigla), 10)
        y -= 15

    y -= 12
    p.text(50, y, "Nenhuma mensagem no formato 'Nome da Loja: Quantidade' foi localizada", 9, "F1", gray=0.45)
    y -= 12
    p.text(50, y, "no historico desses grupos.", 9, "F1", gray=0.45)

    y -= 30
    p.text(50, y, "Origem de cada numero", 12, "F2")
    y -= 8
    p.line(50, y, W - 50, y, 0.5, 0.7)
    y -= 15
    for loja, sigla, qtd, data, grupo, _obs in DADOS:
        p.text(58, y, "%s = %d  |  %s  |  %s" % (sigla, qtd, data, grupo), 8, "F1", gray=0.3)
        y -= 12

    return build([p], path)


def por_loja(pasta):
    os.makedirs(pasta, exist_ok=True)
    feitos = []
    for loja, sigla, qtd, data, grupo, obs in DADOS:
        p = Page()
        y = H - 90
        p.text(50, y, "Contagem de Tablets", 16, "F2", gray=0.35)
        y -= 40
        p.text(50, y, loja, 26, "F2")
        y -= 22
        p.text(50, y, "Sigla: %s" % sigla, 11, "F1", gray=0.4)

        y -= 60
        p.rect(50, y - 30, W - 100, 90, 0.94)
        p.text(70, y, "Quantidade de tablets", 11, "F1", gray=0.35)
        p.text(70, y - 22, str(qtd), 40, "F2")
        if obs:
            p.text(70, y - 48, obs, 9, "F1", gray=0.45)

        y -= 110
        p.text(50, y, "Ultima contagem informada: %s" % data, 11)
        y -= 18
        p.text(50, y, "Origem: %s" % grupo, 9, "F1", gray=0.4)
        y -= 18
        p.text(50, y, "Formato da mensagem: 'Nome da Loja: Quantidade'", 9, "F1", gray=0.4)

        y -= 50
        p.line(50, y, W - 50, y, 0.5, 0.75)
        y -= 16
        p.text(50, y, "Grupo CajuPAR - TI & Infra  |  emitido em 23/09/2026", 9, "F1", gray=0.5)

        nome = sigla.replace("/", "-").replace(" ", "_")
        destino = os.path.join(pasta, "tablets_%s.pdf" % nome)
        build([p], destino)
        feitos.append(destino)
    return feitos


if __name__ == "__main__":
    base = os.path.dirname(os.path.abspath(__file__))
    saida = os.path.join(base, "contagem-tablets")
    os.makedirs(saida, exist_ok=True)
    consol = os.path.join(saida, "contagem-tablets-por-loja.pdf")
    n = consolidado(consol)
    print("consolidado:", consol, n, "bytes")
    for f in por_loja(os.path.join(saida, "por-loja")):
        print("   ", f)
