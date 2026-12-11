#!/usr/bin/env python3
"""Prueft, ob die Code-Spalten jetzt wirklich dicht sind.

Als einfaches Mitglied der Gruppe „Optimierte Förderung" — also genau die
Rolle, die den Beitritts-Code vorher lesen konnte. Direkt an der REST-
Schnittstelle, nicht ueber die Oberflaeche: die kann man weglassen.
"""
import io, json, urllib.request, urllib.error

B = '/private/tmp/claude-501/s/172102045439/scratchpad/'
JWT = io.open(B + '.jwt').read().strip()
ANON = io.open(B + '.anon').read().strip()
URL = 'https://cpxsfctijcsezkspjlxy.supabase.co/rest/v1/'
GID = 'a65b934f-5f80-4b75-8bb7-3839d6c866ec'

def ruf(pfad, titel, erwartung, post=None):
    req = urllib.request.Request(
        URL + pfad,
        data=json.dumps(post).encode() if post is not None else None,
        method='POST' if post is not None else 'GET',
        headers={'apikey': ANON, 'Authorization': 'Bearer ' + JWT,
                 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            d = r.read().decode('utf-8')
            print('%-46s OK   %s' % (titel, d[:90]))
            print('%-46s      erwartet: %s\n' % ('', erwartung))
            return json.loads(d)
    except urllib.error.HTTPError as e:
        grund = e.read().decode('utf-8')
        try:
            grund = json.loads(grund).get('message', grund)
        except Exception:
            pass
        print('%-46s HTTP %d  %s' % (titel, e.code, grund[:80]))
        print('%-46s      erwartet: %s\n' % ('', erwartung))
        return None

print('Als einfaches Mitglied (kein Leiter, kein Trainer):\n')

ruf('groups?select=id,name,join_code&id=eq.' + GID,
    'Beitritts-Code der Gruppe lesen', 'ABGEWIESEN')
ruf('groups?select=id,name&id=eq.' + GID,
    'Gruppe ohne Code lesen', 'geht weiter — die App braucht das')
ruf('athletes?select=id,claim_code&limit=5',
    'claim_code fremder Sportler lesen', 'ABGEWIESEN')
ruf('athletes?select=id,name&limit=5',
    'Sportler ohne Codes lesen', 'geht weiter (nur eigene sichtbar)')
ruf('rpc/group_join_code', 'Code ueber die Funktion holen (kein Leiter)',
    'ABGEWIESEN: Nur die Leitung', post={'gid': GID})
ruf('rpc/my_athlete_codes', 'eigene Codes ueber die Funktion',
    'geht — gibt nur die eigenen', post={})
