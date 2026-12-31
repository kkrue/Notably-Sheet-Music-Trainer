"""What scan-worker.js calls. Part of Sheet Music Trainer's fork of homr (AGPL-3.0)."""
import os
import xml.etree.ElementTree as ET

import cv2
import numpy as np

from homr import main as H
from homr.music_xml_generator import XmlGeneratorArguments, generate_xml
from homr.relieur import process_concat

CONFIG = H.ProcessingConfig(False, False, False, False, -1, False, False, False, False)
ARGS = XmlGeneratorArguments(False, None, None)
pages = {}


async def read(number, pixels, width, height):
    """Reads one page (grey pixels). Keeps it for write()."""
    path = f"/tmp/page{number}.png"
    gray = np.asarray(pixels.to_py(), dtype=np.uint8).reshape(height, width)
    cv2.imwrite(path, cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR))
    try:
        staffs, _ = await H.read_page(path, CONFIG)
        pages[number] = staffs
        return sum(1 for staff in staffs for s in staff if s.rhythm.startswith("note"))
    except H.NoStaffDetectedError:
        pages.pop(number, None)
        return -1
    finally:
        for name in os.listdir("/tmp"):
            if name.startswith(f"page{number}"):
                os.remove("/tmp/" + name)


def write():
    """All pages read so far as one MusicXML text."""
    order = sorted(pages)
    lower = H.parts_with_lower_staff([pages[n] for n in order])
    times = None
    paths = []
    for n in order:
        root = generate_xml(ARGS, pages[n], "", times, lower)
        for note in root.iter("note"):
            note.set("page", str(n))
        path = f"/tmp/out{n:04d}.musicxml"
        ET.ElementTree(root).write(path, encoding="unicode", xml_declaration=True)
        # comments (each note's place on the page) survive only if the parser is told to keep them
        paths.append(path)
        times = H.last_time_signatures(ET.parse(path).getroot())
    if len(paths) == 1:
        with open(paths[0]) as f:
            return f.read()
    parse = ET.parse
    ET.parse = lambda p: parse(p, ET.XMLParser(target=ET.TreeBuilder(insert_comments=True)))
    try:
        merged, _, _ = process_concat(paths)
    finally:
        ET.parse = parse
        for p in paths:
            os.remove(p)
    return ET.tostring(merged, encoding="unicode")


def clear():
    pages.clear()
