# -*- coding: utf-8 -*-
"""
Monta o PDF do periodo a partir do contagens.json da extracao.

Sem dependencia externa (nao ha reportlab nem fpdf nesta maquina): escreve o
PDF na mao. Duas paginas por conteudo - resumo por loja e a grade dia x loja,
que e onde se ve quem parou de contar e em que dia.

    python scripts/relatorio-tablets.py saida-tablets
"""
import json
import os
import sys
from collections import defaultdict

W, H = 841.89, 595.28  # A4 PAISAGEM: a grade tem muitas colunas


def esc(s):
    return str(s).replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")


class Page:
    def __init__(self):
        self.ops = []

    def text(self, x, y, s, size=10, font="F1", gray=None):
        g = "" if gray is None else "%.2f %.2f %.2f rg\n" % (gray, gray, gray)
        reset = "" if gray is None else "0 0 0 rg\n"
        self.ops.append("%sBT /%s %g Tf 1 0 0 1 %g %g Tm (%s) Tj ET\n%s" % (g, font, size, x, y, esc(s), reset))

    def line(self, x1, y1, x2, y2, w=0.5, gray=0.75):
        self.ops.append("%.2f %.2f %.2f RG %g w %g %g m %g %g l S\n" % (gray, gray, gray, w, x1, y1, x2, y2))

    def rect(self, x, y, w, h, gray=0.93):
        self.ops.append("%.2f %.2f %.2f rg %g %g %g %g re f 0 0 0 rg\n" % (gray, gray, gray, x, y, w, h))

    def stream(self):
        return "".join(self.ops).encode("cp1252", "replace")


def build(pages, path):
    n = len(pages)
    f_reg, f_bold = 3 + n * 2, 4 + n * 2
    kids = " ".join("%d 0 R" % (3 + i * 2) for i in range(n))

    objs = [b"<< /Type /Catalog /Pages 2 0 R >>",
            ("<< /Type /Pages /Kids [%s] /Count %d >>" % (kids, n)).encode()]
    for i, pg in enumerate(pages):
        objs.append((
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %g %g] "
            "/Resources << /Font << /F1 %d 0 R /F2 %d 0 R >> >> /Contents %d 0 R >>"
            % (W, H, f_reg, f_bold, 4 + i * 2)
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
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    for off in offsets:
        out += b"%010d 00000 n \n" % off
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    open(path, "wb").write(out)
    return len(out)


def br(dia):
    a, m, d = dia.split("-")
    return "%s/%s" % (d, m)


def main(pasta):
    dados = json.load(open(os.path.join(pasta, "contagens.json"), encoding="utf-8"))
    regs = dados["registros"]
    periodo = dados["periodo"]

    if not regs:
        print("nenhuma contagem no periodo - PDF nao gerado")
        return

    # Vale a ultima contagem de cada dia, igual a regra do painel.
    ultima = {}
    for r in sorted(regs, key=lambda r: r["timestamp"]):
        ultima[(r["sigla"], r["dia"])] = r

    dias = sorted({r["dia"] for r in regs})
    siglas = sorted({r["sigla"] for r in regs})
    nome = {r["sigla"]: r["loja"] for r in regs}

    paginas = []

    # ---------------------------------------------------------- resumo
    p = Page()
    y = H - 50
    p.text(40, y, "Contagem de Tablets - %s a %s" % (br(periodo["de"]), br(periodo["ate"])), 18, "F2")
    y -= 18
    p.text(40, y, "Grupo CajuPAR  |  TI & Infra  -  extraido das mensagens dos grupos de WhatsApp", 9, "F1", gray=0.4)

    y -= 28
    p.rect(40, y - 6, W - 80, 20)
    for x, t in ((48, "Loja"), (250, "Sigla"), (310, "Dias com contagem"), (430, "Valores informados"), (640, "Ultima contagem")):
        p.text(x, y, t, 9, "F2")
    y -= 22

    for s in siglas:
        linhas = [r for r in regs if r["sigla"] == s]
        dias_s = sorted({r["dia"] for r in linhas})
        valores = sorted({r["quantidade"] for r in linhas})
        ult = max(linhas, key=lambda r: r["timestamp"])

        p.text(48, y, nome[s][:34], 9)
        p.text(250, y, s, 9)
        p.text(310, y, "%d de %d" % (len(dias_s), len(dias)), 9)
        txt = ", ".join(str(v) for v in valores)
        p.text(430, y, txt[:36] + ("..." if len(txt) > 36 else ""), 9, "F2" if len(valores) == 1 else "F1")
        p.text(640, y, "%d em %s" % (ult["quantidade"], br(ult["dia"])), 9)
        y -= 14
        p.line(40, y + 4, W - 40, y + 4, 0.3, 0.88)
        y -= 2

    y -= 14
    total_ultimo = sum(max((r for r in regs if r["sigla"] == s), key=lambda r: r["timestamp"])["quantidade"] for s in siglas)
    p.rect(40, y - 6, W - 80, 20, 0.88)
    p.text(48, y, "TOTAL pela ultima contagem de cada loja (%d lojas)" % len(siglas), 10, "F2")
    p.text(430, y, str(total_ultimo), 10, "F2")

    y -= 34
    p.text(40, y, "Lojas com mais de um valor no periodo tiveram o parque alterado (ou erro de contagem) - vale conferir.", 8, "F1", gray=0.45)
    if dados.get("falhas"):
        y -= 12
        p.text(40, y, "Grupos que nao puderam ser lidos: %s" % ", ".join(f["grupo"] for f in dados["falhas"])[:150], 8, "F1", gray=0.45)
    paginas.append(p)

    # ---------------------------------------------- grade dia x loja
    POR_PAGINA = 31
    for bloco in range(0, len(dias), POR_PAGINA):
        fatia = dias[bloco:bloco + POR_PAGINA]
        p = Page()
        y = H - 50
        p.text(40, y, "Contagem por dia", 16, "F2")
        y -= 14
        p.text(40, y, "Vazio = a loja nao enviou contagem naquele dia.", 8, "F1", gray=0.45)

        y -= 24
        x0 = 40
        larg_loja = 46
        col = min(larg_loja, (W - 150) / max(1, len(siglas)))

        p.rect(x0, y - 6, W - 80, 18)
        p.text(x0 + 6, y, "Data", 8, "F2")
        for i, s in enumerate(siglas):
            p.text(x0 + 70 + i * col, y, s[:7], 8, "F2")
        y -= 18

        for dia in fatia:
            p.text(x0 + 6, y, br(dia), 8)
            for i, s in enumerate(siglas):
                r = ultima.get((s, dia))
                if r:
                    p.text(x0 + 70 + i * col, y, str(r["quantidade"]), 8, "F2")
                else:
                    p.text(x0 + 70 + i * col, y, "-", 8, "F1", gray=0.75)
            y -= 13
            p.line(x0, y + 4, W - 40, y + 4, 0.3, 0.9)

        paginas.append(p)

    destino = os.path.join(pasta, "relatorio-tablets.pdf")
    tam = build(paginas, destino)
    print("PDF:", destino, tam, "bytes,", len(paginas), "paginas")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "saida-tablets")
