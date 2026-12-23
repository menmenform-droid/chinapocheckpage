#!/usr/bin/env python3
"""
Extract ALL 22 PO groups (41 files) from D:\CHINA PO SOFTCOPY LBS
and extract/compress all embedded factory product images.
Produces clean JSON + audit summary.
"""
import io
import json
import os
import re
import struct
import zipfile
from pathlib import Path

import fitz
import openpyxl
import xlrd
from PIL import Image

ROOT = Path(r"D:\CHINA PO SOFTCOPY LBS")
APP_DIR = ROOT / "china-po-app"
IMG_DIR = APP_DIR / "po_images"
EXPORT_DIR = APP_DIR / "exports"
IMG_DIR.mkdir(parents=True, exist_ok=True)
EXPORT_DIR.mkdir(parents=True, exist_ok=True)


def save_pil_image(im: Image.Image, item_id: str, max_side: int = 420, quality: int = 80) -> str:
    """Save compressed JPEG thumbnail into po_images/ and return relative path."""
    if im.mode in ("RGBA", "LA", "P"):
        bg = Image.new("RGB", im.size, (255, 255, 255))
        if im.mode == "P":
            im = im.convert("RGBA")
        if im.mode in ("RGBA", "LA"):
            bg.paste(im, mask=im.split()[-1])
        else:
            bg.paste(im)
        im = bg
    elif im.mode != "RGB":
        im = im.convert("RGB")
    im.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    rel = f"po_images/{item_id}.jpg"
    im.save(APP_DIR / rel, format="JPEG", quality=quality, optimize=True)
    return rel


def extract_xlsx_row_images(ws, target_col: int | None = None, min_row: int = 1) -> dict[int, Image.Image]:
    """
    Map 1-based Excel row numbers -> PIL Image for openpyxl ws._images.
    Handles images spanning multiple merged rows by mapping every covered row if needed.
    """
    exact = {}
    span = {}
    for img in ws._images:
        anc = img.anchor
        if not hasattr(anc, "_from"):
            continue
        r1 = anc._from.row + 1
        c1 = anc._from.col + 1
        if r1 < min_row:
            continue
        if target_col is not None and c1 != target_col:
            continue
        try:
            raw = img._data()
            im = Image.open(io.BytesIO(raw))
            im.load()
        except Exception:
            continue
        # Primary row: if rowOff is huge (> 500000 EMU ~ half row), sometimes anchor is slightly above;
        # check midpoint between _from.row and to.row
        r2 = anc.to.row + 1 if hasattr(anc, "to") else r1
        # Exclude trailing row if to.rowOff is tiny (< 100000 EMU)
        if hasattr(anc, "to") and anc.to.row > anc._from.row and getattr(anc.to, "rowOff", 1) < 120000:
            r2 = anc.to.row  # actually ends at previous row
        if r1 not in exact:
            exact[r1] = im
        for rr in range(r1, max(r1, r2) + 1):
            if rr not in span:
                span[rr] = im
    merged = dict(span)
    merged.update(exact)
    return merged


def num(v, default=0.0):
    if v is None or v == "":
        return default
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace(",", "").replace("￥", "").replace("¥", "")
    m = re.search(r"-?\d+(\.\d+)?", s)
    return float(m.group(0)) if m else default


def clean_str(v) -> str:
    if v is None:
        return ""
    s = str(v).strip()
    if s.endswith(".0") and s[:-2].isdigit():
        s = s[:-2]
    return re.sub(r"\s+", " ", s)


def extract_mingyue_escher_images(xls_path: Path) -> dict[int, Image.Image]:
    """Extract row-mapped PNG/JPG blips from BIFF8 .xls (MING YUE 0008737.xls)."""
    raw = xls_path.read_bytes()
    cd = xlrd.compdoc.CompDoc(raw)
    stream = cd.get_named_stream("Workbook") or cd.get_named_stream("Book")

    # 1) Collect Blips in order from MSODRAWINGGROUP (0x00EB + 0x003C)
    pos = 0
    escher_dg = bytearray()
    in_dg = False
    while pos + 4 <= len(stream):
        rec_id, rec_len = struct.unpack_from("<HH", stream, pos)
        pos += 4
        payload = stream[pos : pos + rec_len]
        pos += rec_len
        if rec_id == 0x00EB:
            in_dg = True
            escher_dg.extend(payload)
        elif rec_id == 0x003C and in_dg:
            escher_dg.extend(payload)
        elif in_dg:
            in_dg = False

    blips: list[Image.Image] = []

    def walk_bstore(buf, start, end):
        p = start
        while p + 8 <= end:
            ver_inst, rec_type, rec_len = struct.unpack_from("<HHI", buf, p)
            if rec_type in (0xF000, 0xF001):
                walk_bstore(buf, p + 8, p + 8 + rec_len)
            elif rec_type == 0xF007:  # BSE
                b_ver_inst, b_type, b_len = struct.unpack_from("<HHI", buf, p + 8 + 36)
                b_inst = b_ver_inst >> 4
                skip = 17 if b_inst in (0x6E0, 0x46A, 0x7A8) else 33
                img_data = bytes(buf[p + 8 + 36 + 8 + skip : p + 8 + 36 + 8 + b_len])
                im = Image.open(io.BytesIO(img_data))
                im.load()
                blips.append(im)
            p += 8 + rec_len

    walk_bstore(escher_dg, 0, len(escher_dg))

    # 2) Also parse sheet 0 MSODRAWING (0x00EC) to map blip index (pib) -> row!
    # Find first sheet BOF (second 0x0809 record)
    pos = 0
    bof_count = 0
    escher_sh = bytearray()
    in_sh_draw = False
    while pos + 4 <= len(stream):
        rec_id, rec_len = struct.unpack_from("<HH", stream, pos)
        pos += 4
        payload = stream[pos : pos + rec_len]
        pos += rec_len
        if rec_id == 0x0809:
            bof_count += 1
            if bof_count > 2:
                break
        if bof_count == 2:
            if rec_id == 0x00EC:
                in_sh_draw = True
                escher_sh.extend(payload)
            elif rec_id == 0x003C and in_sh_draw:
                escher_sh.extend(payload)
            else:
                in_sh_draw = False

    row_to_img: dict[int, Image.Image] = {}

    def walk_sp(buf, start, end):
        p = start
        while p + 8 <= end:
            ver_inst, rec_type, rec_len = struct.unpack_from("<HHI", buf, p)
            if rec_type in (0xF002, 0xF003):
                walk_sp(buf, p + 8, p + 8 + rec_len)
            elif rec_type == 0xF004:  # SpContainer
                sub_p = p + 8
                sub_end = p + 8 + rec_len
                pib = None
                row1 = None
                while sub_p + 8 <= sub_end:
                    sv, st, sl = struct.unpack_from("<HHI", buf, sub_p)
                    if st == 0xF00B:  # Opt
                        nprops = sv >> 4
                        for k in range(nprops):
                            pid, pval = struct.unpack_from("<HI", buf, sub_p + 8 + k * 6)
                            if (pid & 0x3FFF) == 260:  # pib (1-based blip index)
                                pib = pval
                    elif st == 0xF010 and sl >= 18:  # ClientAnchor
                        # flags(2), col1(2), dx1(2), row1(2), dy1(2), col2(2), dx2(2), row2(2), dy2(2)
                        _, col1, _, r1, _, col2, _, r2, _ = struct.unpack_from("<HHHHHHHHH", buf, sub_p + 8)
                        row1 = r1 + 1  # 1-based
                    sub_p += 8 + sl
                if pib and row1 and 1 <= pib <= len(blips):
                    row_to_img[row1] = blips[pib - 1]
            p += 8 + rec_len

    walk_sp(escher_sh, 0, len(escher_sh))
    # Fallback sequential mapping if anchor parsing missed any
    if len(row_to_img) < 8 and len(blips) == 8:
        for i, im in enumerate(blips):
            row_to_img.setdefault(11 + i, im)
    return row_to_img


def extract_jinhua_pdf_images(pdf_path: Path) -> list[Image.Image]:
    """Extract all 36 item thumbnails in exact top-to-bottom order from 卡乐芙销售单(08NOV2026).pdf."""
    doc = fitz.open(pdf_path)
    imgs = []
    for pi, page in enumerate(doc):
        infos = page.get_image_info(xrefs=True)
        # Filter to product column (x0 < 100 and y0 > 180 on page 1, y0 > 50 on page 2)
        item_infos = []
        for inf in infos:
            x0, y0, x1, y1 = inf["bbox"]
            if x0 < 100 and (pi > 0 or y0 > 200):
                item_infos.append((y0, inf["xref"]))
        item_infos.sort(key=lambda t: t[0])
        for _, xref in item_infos:
            base = doc.extract_image(xref)
            im = Image.open(io.BytesIO(base["image"]))
            im.load()
            imgs.append(im)
    return imgs


def main():
    items = []
    seq = 0
    vendor_audit = []

    def add_item(
        po_no,
        vendor,
        model_code,
        name_zh,
        qty_per_ctn,
        po_ctn,
        po_total_qty,
        cost_rmb,
        source_file,
        barcode="",
        notes="",
        pil_img=None,
        po_amount_rmb=None,
    ):
        nonlocal seq
        seq += 1
        item_id = f"PO{seq:03d}"
        qpc = round(float(qty_per_ctn), 4) if qty_per_ctn else 0
        if qpc == int(qpc):
            qpc = int(qpc)
        ctn = round(float(po_ctn), 4) if po_ctn else 0
        if ctn == int(ctn):
            ctn = int(ctn)
        tot = round(float(po_total_qty), 4) if po_total_qty else round(qpc * ctn, 4)
        if tot == int(tot):
            tot = int(tot)
        price = round(float(cost_rmb), 4) if cost_rmb else 0.0
        amt = round(float(po_amount_rmb), 2) if po_amount_rmb is not None else round(tot * price, 2)
        photo_path = ""
        if pil_img is not None:
            photo_path = save_pil_image(pil_img, item_id)
        items.append(
            {
                "id": item_id,
                "container": "MBS26-A-9M",
                "poNo": clean_str(po_no),
                "vendor": clean_str(vendor),
                "modelCode": clean_str(model_code),
                "nameZh": clean_str(name_zh),
                "nameEn": "",
                "barcode": clean_str(barcode),
                "costRmb": price,
                "qtyPerCtn": qpc,
                "poCtn": ctn,
                "poTotalQty": tot,
                "poAmountRmb": amt,
                "poPhoto": photo_path,
                "sourceFile": source_file,
                "notes": clean_str(notes),
            }
        )

    def record_audit(label, start_idx):
        sub = items[start_idx:]
        vendor_audit.append(
            {
                "group": label,
                "skus": len(sub),
                "ctns": round(sum(x["poCtn"] for x in sub), 2),
                "totalQty": round(sum(x["poTotalQty"] for x in sub), 2),
                "amountRmb": round(sum(x["poAmountRmb"] for x in sub), 2),
                "photos": sum(1 for x in sub if x["poPhoto"]),
            }
        )

    # ------------------------------------------------------------------
    # 1. BATE (0008521-0008529.xlsx)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"BATE\1\0008521-0008529.xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    imgs = extract_xlsx_row_images(ws, target_col=2, min_row=9)
    # Fill shared/merged-cell images for BATE groups (rows 22-25, 36-38, 59-60, 61-62)
    for base_r, dup_rs in [(22, [23, 24, 25]), (36, [37, 38]), (59, [60]), (61, [62])]:
        if base_r in imgs:
            for dr in dup_rs:
                imgs.setdefault(dr, imgs[base_r])
    for r in range(9, 81):
        model = clean_str(ws.cell(r, 3).value)
        desc = clean_str(ws.cell(r, 4).value)
        ctn = num(ws.cell(r, 5).value)
        qpc = num(ws.cell(r, 6).value)
        tot = num(ws.cell(r, 7).value) or (ctn * qpc)
        price = num(ws.cell(r, 8).value)
        amt = num(ws.cell(r, 9).value)
        if not model and not desc:
            continue
        add_item("0008521-0008529", "BATE 巴特文具", model, desc, qpc, ctn, tot, price, "BATE/1/0008521-0008529.xlsx", pil_img=imgs.get(r), po_amount_rmb=amt)
    record_audit("1. BATE (0008521-0008529)", s0)

    # ------------------------------------------------------------------
    # 2. BATE 补单 (0018931)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"0018931\0018931 - BATE - LBS - 义乌.xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    for r in range(14, 25):
        desc = clean_str(ws.cell(r, 3).value)
        tot = num(ws.cell(r, 6).value)
        price = num(ws.cell(r, 7).value)
        amt = num(ws.cell(r, 8).value)
        ctn = num(ws.cell(r, 9).value)
        if not desc or not tot:
            continue
        qpc = tot / ctn if ctn else tot
        add_item("0018931", "BATE 巴特文具", desc, desc, qpc, ctn, tot, price, "0018931/0018931 - BATE - LBS - 义乌.xlsx", po_amount_rmb=amt)
    record_audit("2. BATE 补单 (0018931)", s0)

    # ------------------------------------------------------------------
    # 3. DEPAI 德派 (0008882-0008885.xlsx — merged final confirmed list of 0008758-0008760 & 0008882-0008885)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"DEPAI\1\0008882-0008885.xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    imgs = extract_xlsx_row_images(ws, target_col=2, min_row=2)
    for r in range(2, 50):
        raw_name = clean_str(ws.cell(r, 1).value)
        ctn = num(ws.cell(r, 3).value)
        tot = num(ws.cell(r, 4).value)
        qpc = num(ws.cell(r, 5).value)
        price = num(ws.cell(r, 6).value)
        amt = num(ws.cell(r, 7).value)
        if not raw_name or not ctn:
            continue
        # Extract model code token (e.g. A12-5, A7-777-1, 32K1008-76, 25-89)
        m = re.search(r"([A-Za-z0-9]+(?:-[A-Za-z0-9]+)+)", raw_name)
        model = m.group(1) if m else raw_name
        add_item("0008758-0008760 / 0008882-0008885", "DEPAI 德派文具", model, raw_name, qpc, ctn, tot, price, "DEPAI/1/0008882-0008885.xlsx", pil_img=imgs.get(r), po_amount_rmb=amt)
    record_audit("3. DEPAI 德派 (0008758-8885)", s0)

    # ------------------------------------------------------------------
    # 4. HAPFULLING 东湖纸品 (0008534-0008537.xlsx)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"HAPFULLING RING NOTE BOOK\1\0008534-0008537.xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    imgs = extract_xlsx_row_images(ws, target_col=2, min_row=4)
    for r in range(4, 37):
        model = clean_str(ws.cell(r, 1).value)
        desc = clean_str(ws.cell(r, 3).value)
        ctn = num(ws.cell(r, 4).value)
        qpc = num(ws.cell(r, 5).value)
        price = num(ws.cell(r, 6).value)
        amt = num(ws.cell(r, 7).value)  # Col 7 is actually Amount!
        if not model or not ctn:
            continue
        tot = ctn * qpc
        add_item("0008534-0008537", "HAPFULLING 东湖纸品", model, f"{desc} 笔记本", qpc, ctn, tot, price, "HAPFULLING RING NOTE BOOK/1/0008534-0008537.xlsx", pil_img=imgs.get(r), po_amount_rmb=amt)
    record_audit("4. HAPFULLING 东湖纸品 (0008534-0008537)", s0)

    # ------------------------------------------------------------------
    # 5. JIA QI 嘉奇儿童用品 (0008493-0008495.xlsx)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"JIA QI children goods\1\0008493-0008495.xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    imgs = extract_xlsx_row_images(ws, target_col=1, min_row=12)
    for r in range(12, 35):
        model = clean_str(ws.cell(r, 2).value)
        desc = clean_str(ws.cell(r, 3).value)
        ctn = num(ws.cell(r, 4).value)
        qpc = num(ws.cell(r, 5).value)
        price = num(ws.cell(r, 6).value)
        amt = num(ws.cell(r, 7).value)
        if not model or not ctn:
            continue
        tot = ctn * qpc
        add_item("0008493-0008495", "JIA QI 嘉奇儿童用品", model, desc, qpc, ctn, tot, price, "JIA QI children goods/1/0008493-0008495.xlsx", pil_img=imgs.get(r), po_amount_rmb=amt)
    record_audit("5. JIA QI 嘉奇 (0008493-0008495)", s0)

    # ------------------------------------------------------------------
    # 6. DELIGAO (0008886-0008888.xlsx)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"DELIGAO\1\0008886-0008888.xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    imgs = extract_xlsx_row_images(ws, target_col=1, min_row=3)
    for r in range(3, 22):
        seq_no = clean_str(ws.cell(r, 2).value)
        name = clean_str(ws.cell(r, 3).value)
        ctn = num(ws.cell(r, 4).value)
        qpc = num(ws.cell(r, 5).value)
        price = num(ws.cell(r, 7).value)
        amt = num(ws.cell(r, 8).value)
        if not name or not ctn:
            continue
        m = re.match(r"^(JM-\d+)", name)
        model = m.group(1) if m else f"DLG-{seq_no}"
        tot = ctn * qpc
        add_item("0008886-0008888", "DELIGAO 德力高", model, name, qpc, ctn, tot, price, "DELIGAO/1/0008886-0008888.xlsx", pil_img=imgs.get(r), po_amount_rmb=amt)
    record_audit("6. DELIGAO (0008886-0008888)", s0)

    # ------------------------------------------------------------------
    # 7. QI MENG TA 启蒙塔积木 (0008894-0008897.xlsx)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"QI MENG TA QIMENT BUIDING BLOCK\1\0008894-0008897.xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb[wb.sheetnames[0]]
    imgs = extract_xlsx_row_images(ws, target_col=5, min_row=18)
    for r in range(18, 36):
        model = clean_str(ws.cell(r, 3).value)
        desc = clean_str(ws.cell(r, 4).value)
        ctn = num(ws.cell(r, 6).value)
        qpc = num(ws.cell(r, 7).value)
        price = num(ws.cell(r, 8).value)
        amt = num(ws.cell(r, 9).value)
        if not model or not ctn:
            continue
        tot = ctn * qpc
        add_item("0008894-0008897", "QI MENG TA 启蒙塔积木", model, f"积木 {model}", qpc, ctn, tot, price, "QI MENG TA QIMENT BUIDING BLOCK/1/0008894-0008897.xlsx", pil_img=imgs.get(r), po_amount_rmb=amt)
    record_audit("7. QI MENG TA 启蒙塔 (0008894-0008897)", s0)

    # ------------------------------------------------------------------
    # 8. FU AI LE 富爱乐体育 (0008538-0008539.xlsx)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"FU AI LE SPORT ITEM\0008538-0008539.xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    imgs = extract_xlsx_row_images(ws, target_col=3, min_row=4)
    for r in range(4, 19):
        desc = clean_str(ws.cell(r, 2).value)
        ctn = num(ws.cell(r, 4).value)
        qpc = num(ws.cell(r, 5).value)
        tot = num(ws.cell(r, 6).value) or (ctn * qpc)
        price = num(ws.cell(r, 7).value)
        amt = num(ws.cell(r, 8).value)
        if not desc or not ctn:
            continue
        m = re.match(r"^(\d{3})", desc)
        model = m.group(1) if m else f"FAL-{r-3:02d}"
        add_item("0008538-0008539", "FU AI LE 富爱乐体育", model, desc, qpc, ctn, tot, price, "FU AI LE SPORT ITEM/0008538-0008539.xlsx", pil_img=imgs.get(r), po_amount_rmb=amt)
    record_audit("8. FU AI LE 富爱乐 (0008538-0008539)", s0)

    # ------------------------------------------------------------------
    # 9. DA FENG TOY 大丰玩具 (0008898.xlsx)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"da feng toy\1\0008898.xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    imgs = extract_xlsx_row_images(ws, target_col=2, min_row=12)
    for r in range(12, 21):
        desc = clean_str(ws.cell(r, 5).value)
        ctn = num(ws.cell(r, 6).value)
        qpc = num(ws.cell(r, 7).value)
        tot = num(ws.cell(r, 8).value) or (ctn * qpc)
        price = num(ws.cell(r, 9).value)
        amt = num(ws.cell(r, 10).value)
        if not desc or not ctn:
            continue
        m = re.search(r"([A-Za-z]{0,2}\d{3,4}[A-Za-z0-9\-]*)", desc)
        model = m.group(1) if m else f"DF-{r-11:02d}"
        add_item("0008898", "DA FENG TOY 大丰玩具", model, desc, qpc, ctn, tot, price, "da feng toy/1/0008898.xlsx", pil_img=imgs.get(r), po_amount_rmb=amt)
    record_audit("9. DA FENG 大丰玩具 (0008898)", s0)

    # ------------------------------------------------------------------
    # 10. MING YUE 茗月笔袋 (0008737.xls)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"MING YUE 茗月 pencil bag\1\0008737.xls"
    wb_xls = xlrd.open_workbook(p)
    sh = wb_xls.sheet_by_index(0)
    my_imgs = extract_mingyue_escher_images(p)
    for r in range(10, 18):  # 0-based rows 10..17 -> Excel rows 11..18
        model = clean_str(sh.cell_value(r, 1))
        desc = clean_str(sh.cell_value(r, 3))
        ctn = num(sh.cell_value(r, 5))
        qpc = num(sh.cell_value(r, 6))
        tot = num(sh.cell_value(r, 7)) or (ctn * qpc)
        price = num(sh.cell_value(r, 9))
        amt = num(sh.cell_value(r, 10))
        if not model or not ctn:
            continue
        add_item("0008737", "MING YUE 茗月文品", model, desc, qpc, ctn, tot, price, "MING YUE 茗月 pencil bag/1/0008737.xls", pil_img=my_imgs.get(r + 1), po_amount_rmb=amt)
    record_audit("10. MING YUE 茗月 (0008737)", s0)

    # ------------------------------------------------------------------
    # 11. ODEMEI 奥德美文具 (Latest 11/19 delivery slip Image_20261120105512_56_80.jpg + photos from 0008757.xlsx)
    # ------------------------------------------------------------------
    s0 = len(items)
    p_od = ROOT / r"ODEMEI\1\0008757.xlsx"
    wb_od = openpyxl.load_workbook(p_od, data_only=True)
    ws_od = wb_od["Sheet1"]
    od_imgs = extract_xlsx_row_images(ws_od, target_col=5, min_row=2)
    # Rows 3..10 in 0008757.xlsx match items 2..9 on the 11/19 delivery slip!
    odemei_rows = [
        ("9936D黑", "9936D黑 办公中性笔大容量(1.0)", 1, 2304, 0.60, 1382.40, None, "11/19送货单替换原Excel M6200"),
        ("M6136-12", "M6136-12色勾线笔(荧光笔188)", 3, 1728, 0.10, 518.40, od_imgs.get(3), "裸价按支算; 1728支=144盒(12色)"),
        ("M6132-12", "M6132*12色(荧光笔188)", 3, 1728, 0.10, 518.40, od_imgs.get(4), "裸价按支算; 1728支=144盒(12色)"),
        ("95181黑", "95181黑 95系列PVC239中性笔", 1, 2304, 0.55, 1267.20, od_imgs.get(5), ""),
        ("M6131-12", "M6131-12色丙烯马克笔", 1, 1728, 0.28, 483.84, od_imgs.get(6), "裸价按支算; 1728支=144盒(¥3.36/盒)"),
        ("M6131-18", "M6131-18色丙烯马克笔", 1, 1728, 0.28, 483.84, od_imgs.get(7), "裸价按支算; 1728支=96盒(¥5.04/盒)"),
        ("M6131-24", "M6131-24色丙烯马克笔", 1, 1728, 0.28, 483.84, od_imgs.get(8), "裸价按支算; 1728支=72盒(¥6.72/盒)"),
        ("M6131-36", "M6131-36色丙烯马克笔", 1, 1728, 0.28, 483.84, od_imgs.get(9), "裸价按支算; 1728支=48盒(¥10.08/盒)"),
        ("M6250-12", "M6250-12色蜡笔(238)", 1, 1152, 0.48, 552.96, od_imgs.get(10), "裸价按支算; 1152支=96桶(¥5.76/桶)"),
    ]
    for model, desc, ctn, qpc, price, amt, im, note in odemei_rows:
        add_item("0008757 / SA-2026-11-1893", "ODEMEI 奥德美文具", model, desc, qpc, ctn, ctn * qpc, price, "ODEMEI/1/Image_20261120105512_56_80.jpg", notes=note, pil_img=im, po_amount_rmb=amt)
    record_audit("11. ODEMEI 奥德美 (0008757)", s0)

    # ------------------------------------------------------------------
    # 12. HIPPO DAHEMA 大河马沙滩玩具 (0008889-0008893.xlsx)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"HIPPO DAHEMA SAND TOY\1\0008889-0008893.xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    for r in range(2, 40):
        model = clean_str(ws.cell(r, 1).value)
        ctn = num(ws.cell(r, 2).value)
        qpc = num(ws.cell(r, 3).value)
        price = num(ws.cell(r, 4).value)
        amt = num(ws.cell(r, 5).value)
        pkg = clean_str(ws.cell(r, 10).value)
        desc = clean_str(ws.cell(r, 11).value)
        if not model or not ctn:
            continue
        full_desc = f"{desc} ({pkg})" if pkg else desc
        add_item("0008889-0008893", "HIPPO DAHEMA 大河马玩具", model, full_desc, qpc, ctn, ctn * qpc, price, "HIPPO DAHEMA SAND TOY/1/0008889-0008893.xlsx", po_amount_rmb=amt)
    record_audit("12. HIPPO DAHEMA 大河马 (0008889-0008893)", s0)

    # ------------------------------------------------------------------
    # 13. GUOPIN 国品文具 (0008530-0008533 (2).xlsx)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"guopin\1\0008530-0008533 (2).xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    for r in range(2, 34):
        desc = clean_str(ws.cell(r, 2).value)
        model = clean_str(ws.cell(r, 3).value)
        ctn = num(ws.cell(r, 4).value)
        qpc = num(ws.cell(r, 5).value)
        price = num(ws.cell(r, 6).value)
        amt = num(ws.cell(r, 9).value)
        if not model or not ctn:
            continue
        add_item("0008530-0008533", "GUOPIN 国品文具", model, f"{desc} {model}", qpc, ctn, ctn * qpc, price, "guopin/1/0008530-0008533 (2).xlsx", po_amount_rmb=amt)
    record_audit("13. GUOPIN 国品 (0008530-0008533)", s0)

    # ------------------------------------------------------------------
    # 14. GP011226 GUOPIN (GP011226 - LBS - 义乌.xlsx — flagged potential duplicate)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"GP011226\GP011226 - LBS - 义乌.xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    for r in range(14, 24):
        model = clean_str(ws.cell(r, 3).value)
        tot = num(ws.cell(r, 6).value)
        price = num(ws.cell(r, 7).value)
        amt = num(ws.cell(r, 8).value)
        ctn = num(ws.cell(r, 9).value)
        if not model or not tot:
            continue
        qpc = tot / ctn if ctn else tot
        add_item("GP011226", "GUOPIN 国品文具 (GP011226)", model, f"笔袋 {model}", qpc, ctn, tot, price, "GP011226/GP011226 - LBS - 义乌.xlsx", notes="⚠️ 疑似与 guopin 0008530-0008533 重复且单价错行，请核对", po_amount_rmb=amt)
    record_audit("14. GP011226 (疑似重复-待确认)", s0)

    # ------------------------------------------------------------------
    # 15. 晨霞文体 Hello Kitty (Copy of 销货单_SA-2026-11-0408(1).xlsx + carton specs from 0008741-0008746.pdf)
    # ------------------------------------------------------------------
    s0 = len(items)
    p = ROOT / r"晨霞文体hello kitty stationery\1\Copy of 销货单_SA-2026-11-0408(1).xlsx"
    wb = openpyxl.load_workbook(p, data_only=True)
    ws = wb["Sheet1"]
    # Exact qtyPerCtn from 0008741-0008746.pdf (6 pages verified)
    cx_qpc_map = {
        "880905": 576, "881203": 720, "880906": 576, "881190": 384, "881198": 288,
        "881219": 288, "881121": 288, "880797": 192, "880777": 96,  "881202": 720,
        "880670": 192, "880672": 384, "881199": 288, "880805": 96,  "880802": 96,
        "880832": 384, "880780": 192, "880673": 288, "880587": 384, "880721": 288,
        "881028": 160, "880961": 576, "880962": 576, "991535": 288, "991536": 288,
        "8390": 288,   "880196": 384, "880366": 144, "880060": 216, "8662": 80,
        "880037": 432, "880038": 432, "881026": 576, "880957": 288, "881013": 384,
        "GMM22301-12": 72, "GMM22302-24": 36, "GMM9203-12": 144, "GMM9203-24": 72,
        "GMM9203-36": 48,  "GMM9503-12": 96,  "GMM9503-24": 48,  "GMM9503-36": 36,
        "881220": 288, "9826": 120,
    }
    for r in range(8, 53):
        desc = clean_str(ws.cell(r, 3).value)
        bc = clean_str(ws.cell(r, 7).value)
        tot = num(ws.cell(r, 9).value)
        orig_price = num(ws.cell(r, 11).value)
        disc = num(ws.cell(r, 12).value, 1.0)
        amt = num(ws.cell(r, 13).value)
        if not desc or not tot:
            continue
        # Extract model code
        m_gmm = re.search(r"(GMM\d+-\d+)", desc)
        m_yz = re.search(r"((?:YZ|TH|yz)\d+|\d{4,6})", desc)
        model = m_gmm.group(1) if m_gmm else (m_yz.group(1).upper() if m_yz else f"CX-{r-7:02d}")
        qpc = None
        for k, v in cx_qpc_map.items():
            if k in model or k in desc:
                qpc = v
                break
        if not qpc:
            qpc = tot
        ctn = round(tot / qpc, 2)
        net_price = round(orig_price * disc, 4)
        note = f"原价¥{orig_price:g}×{int(disc*10)}折" if disc != 1.0 else ""
        if ctn != int(ctn):
            note = (note + "; " if note else "") + f"散箱({int(tot)}/{int(qpc)}每箱)"
        add_item("0008741-0008746 / SA-2026-11-0408", "晨霞文体 Hello Kitty", model, desc, qpc, ctn, tot, net_price, "晨霞文体hello kitty stationery/1/Copy of 销货单_SA-2026-11-0408(1).xlsx", barcode=bc, notes=note, po_amount_rmb=amt)
    record_audit("15. 晨霞文体 Hello Kitty (0008741-0008746)", s0)

    # ------------------------------------------------------------------
    # 16. JINHUA COLORFUL PACKAGING 金华卡乐芙包装 (卡乐芙销售单(08NOV2026).pdf)
    # ------------------------------------------------------------------
    s0 = len(items)
    p_jh = ROOT / r"JINHUA COLORFUL PACKAGING\卡乐芙销售单(08NOV2026).pdf"
    jh_imgs = extract_jinhua_pdf_images(p_jh)
    # Verified all 36 items directly from PDF text + 0008734-0008736.pdf (total 69 ctn, 6600 sets, ¥16,933.00)
    jh_items = [
        ("KL-01", "手提袋 马卡绿 16x22x8cm (6pcs/包)", 100, 2, 2.16, 432.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-02", "手提袋 紫色 16x22x8cm (6pcs/包)", 100, 2, 2.16, 432.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-03", "手提袋 马卡黄 16x22x8cm (6pcs/包)", 100, 2, 2.16, 432.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-04", "手提袋 马卡紫 16x22x8cm (6pcs/包)", 100, 2, 2.16, 432.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-05", "手提袋 桃红 16x22x8cm (6pcs/包)", 100, 2, 2.16, 432.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-06", "手提袋 艳黄 16x22x8cm (6pcs/包)", 100, 2, 2.16, 432.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-07", "手提袋 宝蓝 16x22x8cm (6pcs/包)", 100, 2, 2.16, 432.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-08", "手提袋 艳红 16x22x8cm (6pcs/包)", 100, 2, 2.16, 432.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-09", "手提袋 橙色 16x22x8cm (6pcs/包)", 100, 2, 2.16, 432.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-10", "手提袋 黑色 16x22x8cm (6pcs/包)", 100, 2, 2.16, 432.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-11", "手提袋 圣诞绿 16x22x8cm (6pcs/包)", 100, 2, 2.16, 432.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-12", "手提袋 本色 16x22x8cm (6pcs/包)", 100, 5, 2.04, 1020.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-13", "手提袋 混色A(紫/马卡绿/马卡紫/桃红/艳黄/马卡黄) 16x22x8cm", 100, 3, 2.22, 666.00, "彩绳+彩页 6pcs/opp 包混"),
        ("KL-14", "手提袋 混色B(宝蓝/圣诞绿/艳红/橙/黑/本色) 16x22x8cm", 100, 3, 2.22, 666.00, "彩绳+彩页 6pcs/opp 包混"),
        ("KL-15", "手提袋 金属金 16x22x8cm (6pcs/包)", 100, 3, 2.28, 684.00, "彩绳+彩页 6pcs/opp 包混"),
        ("KL-16", "手提袋 艳红 22x27x11cm (6pcs/包)", 100, 2, 2.70, 540.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-17", "手提袋 圣诞绿 22x27x11cm (6pcs/包)", 100, 2, 2.70, 540.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-18", "手提袋 宝蓝 22x27x11cm (6pcs/包)", 100, 2, 2.70, 540.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-19", "手提袋 马卡紫 22x27x11cm (6pcs/包)", 100, 2, 2.70, 540.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-20", "手提袋 马卡绿 22x27x11cm (6pcs/包)", 100, 2, 2.70, 540.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-21", "手提袋 本色 22x27x11cm (6pcs/包)", 100, 2, 2.70, 540.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-22", "手提袋 紫色 22x27x11cm (6pcs/包)", 100, 2, 2.70, 540.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-23", "手提袋 玫红 22x27x11cm (6pcs/包)", 100, 2, 2.70, 540.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-24", "手提袋 金属金 22x27x11cm (6pcs/包)", 100, 2, 3.40, 680.00, "彩绳+彩页 6pcs/opp 飞机孔"),
        ("KL-25", "手提袋 本色 26x33x12cm (5pcs/包)", 100, 1, 2.75, 275.00, "5pcs/飞机孔 2层7丝圆孔"),
        ("KL-26", "手提袋 马卡紫 26x33x12cm (5pcs/包)", 100, 1, 2.75, 275.00, "彩绳+彩页 5pcs/飞机孔"),
        ("KL-27", "手提袋 马卡绿 26x33x12cm (5pcs/包)", 100, 1, 2.75, 275.00, "彩绳+彩页 5pcs/飞机孔"),
        ("KL-28", "手提袋 紫色 26x33x12cm (5pcs/包)", 100, 1, 2.75, 275.00, "彩绳+彩页 5pcs/飞机孔"),
        ("KL-29", "手提袋 桃红 26x33x12cm (5pcs/包)", 100, 1, 2.75, 275.00, "彩绳+彩页 5pcs/飞机孔"),
        ("KL-30", "手提袋 宝蓝 26x33x12cm (5pcs/包)", 100, 1, 2.75, 275.00, "彩绳+彩页 5pcs/飞机孔"),
        ("KL-31", "手提袋 圣诞绿 26x33x12cm (5pcs/包)", 100, 1, 2.75, 275.00, "彩绳+彩页 5pcs/飞机孔"),
        ("KL-32", "手提袋 艳红 26x33x12cm (5pcs/包)", 100, 1, 2.75, 275.00, "彩绳+彩页 5pcs/飞机孔"),
        ("KL-33", "手提袋 金属金 26x33x12cm (6pcs/包)", 100, 1, 3.55, 355.00, "彩绳+彩页 6pcs/飞机孔"),
        ("HB2301", "手提袋 花色系列 HB2301 16x22x8cm (12pcs/包)", 50, 2, 5.30, 530.00, "花色系列 12pcs/opp 包混"),
        ("HB2310", "手提袋 花色系列 HB2310 16x22x8cm (12pcs/包)", 50, 2, 5.30, 530.00, "花色系列 12pcs/opp 包混"),
        ("HB2311", "手提袋 花色系列 HB2311 16x22x8cm (12pcs/包)", 50, 2, 5.30, 530.00, "花色系列 12pcs/opp 包混"),
    ]
    for idx, (model, desc, qpc, ctn, price, amt, note) in enumerate(jh_items):
        im = jh_imgs[idx] if idx < len(jh_imgs) else None
        add_item("0008734-0008736", "JINHUA COLORFUL 金华卡乐芙包装", model, desc, qpc, ctn, qpc * ctn, price, "JINHUA COLORFUL PACKAGING/卡乐芙销售单(08NOV2026).pdf", notes=note, pil_img=im, po_amount_rmb=amt)
    record_audit("16. JINHUA 卡乐芙包装 (0008734-0008736)", s0)

    # ------------------------------------------------------------------
    # 17. 小精灵 GUANGYI (0008747-0008749.xlsx + 0008747-0008749.pdf)
    # ------------------------------------------------------------------
    s0 = len(items)
    p_xj = ROOT / r"0008747-0008749\0008747-0008749 - 小精灵 guangyi - LBS - 义乌.xlsx"
    wb_xj = openpyxl.load_workbook(p_xj, data_only=True)
    ws_xj = wb_xj["Sheet2"]
    xj_codes = [
        "38194A", "38194B", "38183F", "38200", "38210F", "BD980", "BD1018", "BD1010", "BD989",
        "BD988", "KT9552", "6811", "6812", "6848A", "6848B", "XP89017", "XP89015", "58146",
        "58148", "S-262", "S-337", "18167", "18165", "HD7501",
    ]
    for i, code in enumerate(xj_codes):
        r = i + 1
        qpc = num(ws_xj.cell(r, 1).value)
        ctn = num(ws_xj.cell(r, 2).value)
        price = num(ws_xj.cell(r, 3).value)
        amt = num(ws_xj.cell(r, 4).value)
        add_item("0008747-0008749", "小精灵 GUANGYI 冠艺金属", code, f"铁盒/文具盒 {code}", qpc, ctn, qpc * ctn, price, "0008747-0008749/0008747-0008749.pdf", po_amount_rmb=amt)
    record_audit("17. 小精灵 GUANGYI (0008747-0008749)", s0)

    # ------------------------------------------------------------------
    # 18. HARBIN 哈尔滨恋尚泥 (0008752-0008753.jpeg)
    # ------------------------------------------------------------------
    s0 = len(items)
    harbin_rows = [
        ("LS1052", "恋尚泥 糖心布丁", 120, 4, 2.4, 1152.0),
        ("LS0376", "恋尚泥 马上幸福(云朵)", 120, 4, 2.7, 1296.0),
        ("LS0413-A", "恋尚泥 拉布泡泡泥 (LS0413)", 120, 4, 2.5, 1200.0),
        ("LS0413-B", "恋尚泥 草莓甜心 (LS0413)", 120, 4, 2.5, 1200.0),
        ("LS1304", "恋尚泥 灵动萌宠", 120, 4, 2.2, 1056.0),
        ("LS2042", "恋尚泥 呆萌大嘴怪(透闪)", 120, 3, 2.7, 972.0),
        ("LS2035-A", "恋尚泥 梦幻星河(夜光) (LS2035)", 240, 3, 1.4, 1008.0),
        ("LS0918", "恋尚泥 珠光液态玻璃泥", 240, 3, 1.4, 1008.0),
        ("LS2035-B", "恋尚泥 梦幻星河(云朵) (LS2035)", 240, 4, 1.4, 1344.0),
        ("LS1007", "恋尚泥 小手提小菜一碟", 216, 4, 1.0, 864.0),
        ("LS1069-A", "恋尚泥 小动物派对 (LS1069)", 192, 4, 1.2, 921.6),
        ("LS1069-B", "恋尚泥 水果泡芙塔 (LS1069)", 192, 4, 1.2, 921.6),
    ]
    for model, desc, qpc, ctn, price, amt in harbin_rows:
        add_item("0008752-0008753", "HARBIN 哈尔滨恋尚泥", model, desc, qpc, ctn, qpc * ctn, price, "harbin xiang fang slime/1/0008752-0008753.jpeg", po_amount_rmb=amt)
    record_audit("18. HARBIN 恋尚泥 (0008752-0008753)", s0)

    # ------------------------------------------------------------------
    # 19. XILAMI 西拉米 (0008738-0008739.pdf)
    # ------------------------------------------------------------------
    s0 = len(items)
    xilami_rows = [
        ("XLM-6CM-01", "6cm 常规足球捏捏球 (55个/桶)", 440, 2, 1.3, 1144.0),
        ("XLM-6CM-02", "6cm 环保月亮球 (55个/桶)", 440, 2, 1.3, 1144.0),
        ("XLM-6CM-03", "6cm 足球网球棒球捏捏球", 440, 2, 1.3, 1144.0),
        ("XLM-6CM-04", "6cm 小黄鸭捏捏球", 440, 2, 1.3, 1144.0),
        ("XLM-6CM-05", "6cm 卡皮巴拉捏捏球", 440, 2, 1.3, 1144.0),
        ("XLM-6CM-06", "6cm 新款鸭子捏捏球", 440, 2, 1.3, 1144.0),
        ("XLM-9CM-07", "9cm 大黄鸭捏捏球 (16个/桶)", 128, 3, 4.5, 1728.0),
        ("XLM-9CM-08", "9cm 新款鸭子捏捏球 (16个/桶)", 128, 3, 4.5, 1728.0),
        ("XLM-9CM-09", "9cm 常规足球捏捏球 (16个/桶)", 128, 3, 4.5, 1728.0),
        ("XLM-6CM-10", "6cm 绑腕球 足球网棒 (1盒12个/32盒箱)", 384, 1, 1.8, 691.2),
        ("XLM-6CM-11", "6cm 绑腕球 六色月亮球 (1盒12个/32盒箱)", 384, 1, 1.8, 691.2),
    ]
    for model, desc, qpc, ctn, price, amt in xilami_rows:
        add_item("0008738-0008739", "XILAMI 西拉米工艺品", model, desc, qpc, ctn, qpc * ctn, price, "XILAMI 西拉米 squishy ball/0008738-0008739.pdf", po_amount_rmb=amt)
    record_audit("19. XILAMI 西拉米 (0008738-0008739)", s0)

    # ------------------------------------------------------------------
    # 20. ZAO RI 早日书包 (Image_20261126113532_84_40.jpg — latest 14-ctn shipment)
    # ------------------------------------------------------------------
    s0 = len(items)
    zaori_rows = [
        ("8492-1", "早日书包 冰雪/蜘蛛侠/美国队长 14寸", 60, 2, 27.0, 3240.0),
        ("8492-2", "早日书包 6图款式", 60, 2, 27.0, 3240.0),
        ("8492-3", "早日书包 冰雪/蜘蛛侠/库洛米/奥特曼", 120, 1, 22.0, 2640.0),
        ("8492-4", "早日书包 6图款式 (¥20)", 120, 1, 20.0, 2400.0),
        ("8492-5", "早日书包 混色款", 120, 1, 21.5, 2580.0),
        ("8492-6", "早日书包 6图款式 (¥27)", 60, 2, 27.0, 3240.0),
        ("8492-7", "早日书包 3图款式", 60, 1, 31.0, 1860.0),
        ("8492-8", "早日书包 3色款式", 60, 2, 30.0, 3600.0),
        ("8492-9", "早日书包 米白/粉/灰", 60, 2, 24.5, 2940.0),
    ]
    for model, desc, qpc, ctn, price, amt in zaori_rows:
        add_item("0008492", "ZAO RI 早日书包", model, desc, qpc, ctn, qpc * ctn, price, "zao ri bag/1/Image_20261126113532_84_40.jpg", notes="按修改版实发14件照片录入", po_amount_rmb=amt)
    record_audit("20. ZAO RI 早日书包 (0008492)", s0)

    # ------------------------------------------------------------------
    # 21. 志香玩具商行 (0008899.pdf — item 1 353-4 crossed out)
    # ------------------------------------------------------------------
    s0 = len(items)
    zhixiang_rows = [
        ("FX7330", "FX7330 三阶魔方", 144, 4, 4.0, 2304.0),
        ("FX7423", "FX7423 三阶碳纤维魔方", 144, 4, 5.0, 2880.0),
        ("HF-140C", "HF-140C 双镀陀螺", 288, 2, 3.5, 2016.0),
        ("SM109", "SM109 彩虹圈", 180, 2, 2.3, 828.0),
        ("355-1", "355-1 灯光YOYO球", 480, 2, 2.7, 2592.0),
    ]
    for model, desc, qpc, ctn, price, amt in zhixiang_rows:
        add_item("0008899", "ZHI XIANG 志香玩具商行", model, desc, qpc, ctn, qpc * ctn, price, "0008899.pdf", notes="原第1项353-4合金YOYO已划掉", po_amount_rmb=amt)
    record_audit("21. 志香玩具 (0008899)", s0)

    # ------------------------------------------------------------------
    # 22. 临沂礁石文具 超轻粘土 (0008755.pdf)
    # ------------------------------------------------------------------
    s0 = len(items)
    jiaoshi_rows = [
        ("LC-12S", "超轻粘土 12色 (Light Clay 12's)", 144, 25, 1.09, 3924.0),
        ("LC-24S", "超轻粘土 24色 (Light Clay 24's)", 72, 15, 2.18, 2354.4),
        ("LC-36S", "超轻粘土 36色 (Light Clay 36's)", 48, 10, 3.27, 1569.6),
    ]
    for model, desc, qpc, ctn, price, amt in jiaoshi_rows:
        add_item("0008755", "临沂礁石文具 (JiaoShi)", model, desc, qpc, ctn, qpc * ctn, price, "0008755.pdf", po_amount_rmb=amt)
    record_audit("22. 临沂礁石文具 (0008755)", s0)

    # Save raw JSON
    raw_out = EXPORT_DIR / "MBS26-A-9M_PO_Raw.json"
    raw_out.write_text(json.dumps({"items": items, "audit": vendor_audit}, ensure_ascii=False, indent=2), encoding="utf-8")

    # Print comprehensive audit table
    print(f"\n{'GROUP':44s} | {'SKUs':>4s} | {'CTNs':>7s} | {'TotalQty':>9s} | {'RMB Amount':>11s} | {'Photos':>6s}")
    print("-" * 96)
    for a in vendor_audit:
        print(f"{a['group']:44s} | {a['skus']:4d} | {a['ctns']:7.2f} | {a['totalQty']:9.0f} | {a['amountRmb']:11.2f} | {a['photos']:6d}")
    print("-" * 96)
    tot_skus = sum(a["skus"] for a in vendor_audit)
    tot_ctns = sum(a["ctns"] for a in vendor_audit)
    tot_qty = sum(a["totalQty"] for a in vendor_audit)
    tot_amt = sum(a["amountRmb"] for a in vendor_audit)
    tot_ph = sum(a["photos"] for a in vendor_audit)
    print(f"{'GRAND TOTAL (ALL 22 PO GROUPS / 41 FILES)':44s} | {tot_skus:4d} | {tot_ctns:7.2f} | {tot_qty:9.0f} | {tot_amt:11.2f} | {tot_ph:6d}")

    # Check total size of po_images/
    total_kb = sum(f.stat().st_size for f in IMG_DIR.glob("*.jpg")) / 1024
    print(f"\nSaved {tot_ph} compressed factory photos -> {IMG_DIR} (Total {total_kb/1024:.2f} MB)")


if __name__ == "__main__":
    main()
