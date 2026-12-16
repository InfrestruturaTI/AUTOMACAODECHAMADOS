# -*- coding: utf-8 -*-
"""
Gera a planilha (.xlsx) da contagem de tablets a partir do contagens.json.

Nao ha openpyxl nem xlsxwriter nesta maquina, mas .xlsx e um ZIP com alguns
XML - e `zipfile` e biblioteca padrao. Sai com tres abas, que o Google Drive
converte em Planilhas preservando as abas e os numeros como numero (dao soma e
media sem precisar converter nada).

    python scripts/planilha-tablets.py saida-tablets
"""
import json
import os
import sys
import zipfile
from datetime import datetime

ESC = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}


def esc(texto):
    return "".join(ESC.get(c, c) for c in str(texto))


def col(indice):
    """0 -> A, 25 -> Z, 26 -> AA."""
    nome = ""
    indice += 1
    while indice:
        indice, resto = divmod(indice - 1, 26)
        nome = chr(65 + resto) + nome
    return nome


def celula(ref, valor, estilo=0):
    if valor is None or valor == "":
        return ""
    if isinstance(valor, (int, float)):
        return f'<c r="{ref}" s="{estilo}"><v>{valor}</v></c>'
    return f'<c r="{ref}" s="{estilo}" t="inlineStr"><is><t xml:space="preserve">{esc(valor)}</t></is></c>'


def folha(linhas, larguras=None, congelar=True):
    """Uma aba. Linha 0 e cabecalho (negrito), e fica congelada no topo."""
    partes = []
    for i, linha in enumerate(linhas, start=1):
        celulas = "".join(celula(f"{col(j)}{i}", v, 1 if i == 1 else 0) for j, v in enumerate(linha))
        partes.append(f'<row r="{i}">{celulas}</row>')

    cols = ""
    if larguras:
        cols = "<cols>" + "".join(
            f'<col min="{j+1}" max="{j+1}" width="{w}" customWidth="1"/>' for j, w in enumerate(larguras)
        ) + "</cols>"

    painel = (
        '<sheetViews><sheetView workbookViewId="0">'
        '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
        "</sheetView></sheetViews>"
        if congelar
        else ""
    )

    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f"{painel}{cols}<sheetData>{''.join(partes)}</sheetData></worksheet>"
    )


def escrever(caminho, abas):
    """abas: lista de (nome, xml_da_folha)."""
    tipos = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        + "".join(
            f'<Override PartName="/xl/worksheets/sheet{i+1}.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            for i in range(len(abas))
        )
        + "</Types>"
    )

    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )

    sheets = "".join(
        f'<sheet name="{esc(nome)}" sheetId="{i+1}" r:id="rId{i+1}"/>' for i, (nome, _) in enumerate(abas)
    )
    workbook = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f"<sheets>{sheets}</sheets></workbook>"
    )

    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + "".join(
            f'<Relationship Id="rId{i+1}" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
            f'Target="worksheets/sheet{i+1}.xml"/>'
            for i in range(len(abas))
        )
        + f'<Relationship Id="rId{len(abas)+1}" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        "</Relationships>"
    )

    # Dois estilos so: normal (0) e negrito (1), usado no cabecalho.
    styles = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
        '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
        '<fills count="1"><fill><patternFill patternType="none"/></fill></fills>'
        '<borders count="1"><border/></borders>'
        '<cellStyleXfs count="1"><xf/></cellStyleXfs>'
        '<cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs>'
        "</styleSheet>"
    )

    with zipfile.ZipFile(caminho, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", tipos)
        z.writestr("_rels/.rels", rels)
        z.writestr("xl/workbook.xml", workbook)
        z.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        z.writestr("xl/styles.xml", styles)
        for i, (_, xml) in enumerate(abas):
            z.writestr(f"xl/worksheets/sheet{i+1}.xml", xml)


def br(dia):
    a, m, d = dia.split("-")
    return f"{d}/{m}/{a}"


def main(pasta):
    dados = json.load(open(os.path.join(pasta, "contagens.json"), encoding="utf-8"))
    regs = sorted(dados["registros"], key=lambda r: r["timestamp"])
    periodo = dados["periodo"]

    dias = sorted({r["dia"] for r in regs})
    siglas = sorted({r["sigla"] for r in regs})
    nome = {r["sigla"]: r["loja"] for r in regs}

    # Vale a ultima contagem de cada dia.
    ultima = {}
    for r in regs:
        ultima[(r["sigla"], r["dia"])] = r

    # ------------------------------------------------------------- resumo
    resumo = [["Loja", "Sigla", "Tablets", "Dias com contagem", "Dias no período", "Última contagem", "Valores vistos"]]
    total = 0
    for s in siglas:
        linhas = [r for r in regs if r["sigla"] == s]
        ult = linhas[-1]
        valores = sorted({r["quantidade"] for r in linhas})
        total += ult["quantidade"]
        resumo.append([
            nome[s], s, ult["quantidade"],
            len({r["dia"] for r in linhas}), len(dias),
            br(ult["dia"]),
            ", ".join(str(v) for v in valores),
        ])
    resumo.append([])
    resumo.append(["TOTAL (última contagem de cada loja)", "", total, "", "", "", ""])

    # ------------------------------------------------------------ por dia
    por_dia = [["Data"] + siglas]
    for dia in dias:
        por_dia.append([br(dia)] + [ultima.get((s, dia), {}).get("quantidade", "") for s in siglas])

    # --------------------------------------------------------- contagens
    detalhe = [["Data", "Turno", "Sigla", "Loja", "Tablets", "Observação", "Grupo", "Quem enviou", "Mensagem"]]
    for r in regs:
        detalhe.append([
            br(r["dia"]), r["turno"], r["sigla"], r["loja"], r["quantidade"],
            r.get("observacao") or "", r["grupo"], r.get("autor") or "", r.get("trecho") or "",
        ])

    abas = [
        ("Resumo", folha(resumo, [34, 10, 10, 18, 16, 16, 18])),
        ("Por dia", folha(por_dia, [12] + [9] * len(siglas))),
        ("Contagens", folha(detalhe, [12, 9, 9, 28, 9, 22, 38, 20, 46])),
    ]

    destino = os.path.join(pasta, "contagem-tablets.xlsx")
    escrever(destino, abas)
    print(f"planilha: {destino}")
    print(f"  Resumo: {len(siglas)} lojas, total {total}")
    print(f"  Por dia: {len(dias)} dias x {len(siglas)} lojas")
    print(f"  Contagens: {len(regs)} linhas")
    print(f"  periodo {br(periodo['de'])} a {br(periodo['ate'])}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "saida-tablets")
