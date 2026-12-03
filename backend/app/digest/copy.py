"""Digest copy (spec §7.4; M2 D11). Built only from counts and the user's own place label: no
police text, so the rule against describing people holds by construction.

Titles:
- one place: «Uke 46: rolig ved Skolen» or «Uke 46: 2 hendelser ved Skolen»;
- several places: «Uke 46: rolig rundt stedene dine» or «Uke 46: 4 hendelser rundt stedene dine».

«Hendelser» counts matched incidents only. The body gives the severe and the imprecise-nearby
counts: «1 alvorlig. 2 til er bare oppgitt med bydel.», or in a quiet week «Ingen hendelser siste
7 dager.»
"""

from __future__ import annotations


def hendelser(n: int) -> str:
    return f"{n} hendelse" if n == 1 else f"{n} hendelser"


def digest_title(*, week_number: int, matched: int, labels: list[str]) -> str:
    where = f"ved {labels[0]}" if len(labels) == 1 else "rundt stedene dine"
    what = "rolig" if matched == 0 else hendelser(matched)
    return f"Uke {week_number}: {what} {where}"


def digest_body(*, matched: int, severe: int, imprecise_nearby: int) -> str:
    if matched == 0:
        body = "Ingen hendelser siste 7 dager."
        if imprecise_nearby:
            body += f" {imprecise_nearby} i nærheten er bare oppgitt med bydel."
        return body
    parts = [f"{severe} alvorlig{'' if severe == 1 else 'e'}." if severe else "Ingen alvorlige."]
    if imprecise_nearby:
        parts.append(f"{imprecise_nearby} til er bare oppgitt med bydel.")
    return " ".join(parts)
