#!/usr/bin/env python3
"""Jahrgänge des Reglements gegeneinander halten.

Aufruf:  python3 -I vergleich.py <a.json> <b.json> [--namen]

Zeigt je Paar: wie viele Übungen dazukamen, wegfielen, und bei wie vielen
sich der Punktwert geändert hat.  Die Punktwerte sind das Entscheidende:
ein geänderter Name macht einen alten Wettkampf nicht falsch, ein
geänderter Punktwert schon.
"""
import json, sys

a_pfad, b_pfad = sys.argv[1], sys.argv[2]
namen = '--namen' in sys.argv
A = json.load(open(a_pfad))
B = json.load(open(b_pfad))

nur_a = sorted(set(A) - set(B))
nur_b = sorted(set(B) - set(A))
gemeinsam = sorted(set(A) & set(B))

punkte_anders = [(c, A[c]['points'], B[c]['points']) for c in gemeinsam
                 if abs(float(A[c]['points']) - float(B[c]['points'])) > 0.001]
namen_anders = [(c, A[c]['name'], B[c]['name']) for c in gemeinsam
                if A[c]['name'].strip() != B[c]['name'].strip()]

ka = a_pfad.split('/')[-1].replace('.json', '')
kb = b_pfad.split('/')[-1].replace('.json', '')
print(f'{ka} ({len(A)}) → {kb} ({len(B)})')
print(f'  nur in {ka}: {len(nur_a)}   nur in {kb}: {len(nur_b)}   gemeinsam: {len(gemeinsam)}')
print(f'  PUNKTE geändert: {len(punkte_anders)}')
for c, pa, pb in punkte_anders[:40]:
    print(f'    {c}  {pa} → {pb}   {B[c]["name"][:52]}')
if len(punkte_anders) > 40:
    print(f'    … und {len(punkte_anders)-40} weitere')
if nur_b[:15]:
    print(f'  neu in {kb}: ' + ', '.join(nur_b[:15]) + (' …' if len(nur_b) > 15 else ''))
if nur_a[:15]:
    print(f'  weg nach {kb}: ' + ', '.join(nur_a[:15]) + (' …' if len(nur_a) > 15 else ''))
if namen:
    print(f'  Namen geändert: {len(namen_anders)}')
    for c, na, nb in namen_anders[:25]:
        print(f'    {c}  „{na[:40]}" → „{nb[:40]}"')
