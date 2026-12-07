"""Spell out catalogue designations, so "Alpha Centauri" and "61 Cygni" can be searched for."""

import re

GREEK = {
    "Alp": "Alpha", "Bet": "Beta", "Gam": "Gamma", "Del": "Delta", "Eps": "Epsilon", "Zet": "Zeta",
    "Eta": "Eta", "The": "Theta", "Iot": "Iota", "Kap": "Kappa", "Lam": "Lambda", "Mu": "Mu",
    "Nu": "Nu", "Xi": "Xi", "Omi": "Omicron", "Pi": "Pi", "Rho": "Rho", "Sig": "Sigma",
    "Tau": "Tau", "Ups": "Upsilon", "Phi": "Phi", "Chi": "Chi", "Psi": "Psi", "Ome": "Omega",
}

# Latin genitive of each of the 88 constellations, by its three-letter code.
CONSTELLATIONS = dict(
    entry.split(" ", 1)
    for entry in """And Andromedae|Ant Antliae|Aps Apodis|Aqr Aquarii|Aql Aquilae|Ara Arae|Ari Arietis|Aur Aurigae
|Boo Boötis|Cae Caeli|Cam Camelopardalis|Cnc Cancri|CVn Canum Venaticorum|CMa Canis Majoris|CMi Canis Minoris
|Cap Capricorni|Car Carinae|Cas Cassiopeiae|Cen Centauri|Cep Cephei|Cet Ceti|Cha Chamaeleontis|Cir Circini
|Col Columbae|Com Comae Berenices|CrA Coronae Australis|CrB Coronae Borealis|Crv Corvi|Crt Crateris|Cru Crucis
|Cyg Cygni|Del Delphini|Dor Doradus|Dra Draconis|Equ Equulei|Eri Eridani|For Fornacis|Gem Geminorum|Gru Gruis
|Her Herculis|Hor Horologii|Hya Hydrae|Hyi Hydri|Ind Indi|Lac Lacertae|Leo Leonis|LMi Leonis Minoris|Lep Leporis
|Lib Librae|Lup Lupi|Lyn Lyncis|Lyr Lyrae|Men Mensae|Mic Microscopii|Mon Monocerotis|Mus Muscae|Nor Normae
|Oct Octantis|Oph Ophiuchi|Ori Orionis|Pav Pavonis|Peg Pegasi|Per Persei|Phe Phoenicis|Pic Pictoris|Psc Piscium
|PsA Piscis Austrini|Pup Puppis|Pyx Pyxidis|Ret Reticuli|Sge Sagittae|Sgr Sagittarii|Sco Scorpii|Scl Sculptoris
|Sct Scuti|Ser Serpentis|Sex Sextantis|Tau Tauri|Tel Telescopii|Tri Trianguli|TrA Trianguli Australis
|Tuc Tucanae|UMa Ursae Majoris|UMi Ursae Minoris|Vel Velorum|Vir Virginis|Vol Volantis|Vul Vulpeculae"""
    .replace("\n", "")
    .split("|")
)


def designations(row: dict) -> list[str]:
    """Bayer then Flamsteed names from the HYG row, with the component letter where the Gliese label has one."""
    constellation = CONSTELLATIONS.get((row.get("con") or "").strip())
    if not constellation:
        return []

    found = []
    letter, _, index = (row.get("bayer") or "").strip().partition("-")
    if letter in GREEK:
        if index:
            found.append(f"{GREEK[letter]} {index} {constellation}")
        found.append(f"{GREEK[letter]} {constellation}")
    number = (row.get("flam") or "").strip()
    if number:
        found.append(f"{number} {constellation}")

    component = re.search(r"\d\s*([A-D])$", (row.get("gl") or "").strip())
    if component:
        found = [f"{designation} {component.group(1)}" for designation in found] + found
    return found


def display_name(row: dict) -> str:
    """A proper name if there is one, then a spelled-out designation, then a catalogue label."""
    proper = (row.get("proper") or "").strip()
    if proper:
        return proper
    found = designations(row)
    if found:
        return found[0]
    label = " ".join((row.get("bf") or row.get("gl") or "").split())
    if label:
        return label
    return f"HIP {row['hip']}" if row.get("hip") else f"HYG {row['id']}"


def aliases(row: dict, name: str) -> list[str]:
    if name == "Sol":
        return ["Sun"]
    return [designation for designation in designations(row) if designation != name]
