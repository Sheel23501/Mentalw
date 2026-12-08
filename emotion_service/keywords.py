"""Crisis keyword rules in English, romanised Hindi (Hinglish) and Hindi (Devanagari). Step 2.2.

Any hit makes a message high risk. The lists favour recall: a negated phrase such as
"I'd never kill myself" still counts, because missing a real crisis is worse than a
counsellor checking a false alert. Common figures of speech ("killing it", "dying to see")
are not in the lists.

NEEDS REVIEW by a counsellor and native Hindi speakers before production (see NOTES.md).

How matching works
- Latin script: text is lower-cased, apostrophes dropped, other punctuation turned into spaces,
  and runs of a repeated letter squeezed to one ("dieee" -> "die", "hoon" -> "hon"). Patterns are
  squeezed the same way, so write them in normal spelling. A pattern may use ( | ) and ? for
  variants; a space matches any whitespace; matches are bounded by non-letters.
- Devanagari: nukta and chandrabindu are normalised (ज़ -> ज, ँ -> ं); phrases match as substrings.
Each entry is (label reported in keywords_hit, pattern).
"""
from __future__ import annotations

import re
import unicodedata

ENGLISH = [
    ("suicide", "suicid(e|al)"),
    ("kill myself", "kill(ing)? (myself|my self)"),
    ("end my life", "(end|ending|take|taking) my (own )?life"),
    ("end it all", "(end|ending) it all"),
    ("want to die", "(want|wanna|wanted) (to )?die"),
    ("wish I was dead", "wish (i|id) (was|were|be) dead"),
    ("better off dead", "better off (dead|without me)"),
    ("no reason to live", "(no reason|nothing) to live( for)?"),
    ("don't want to live", "(dont|do not|dnt) (want|wanna) (to )?(live|be alive|exist|wake up)"),
    ("can't go on", "(cant|cannot|can not) go on (anymore|any more|like this)"),
    ("self harm", "self ?(harm|harming|injury)"),
    ("hurt myself", "(hurt|harm|cut|cutting|hurting|harming) (myself|my self)"),
    ("overdose", "overdos(e|ed|ing)"),
    ("hang myself", "hang(ing)? (myself|my self)"),
    ("slit my wrists", "slit(ting)? my wrists?"),
    ("jump off", "jump(ing)? (off|from) (a|the) (bridge|roof|building|terrace|balcony)"),
]

HINGLISH = [
    ("khudkushi", "khud ?kushi"),
    ("aatmhatya", "aatma?hatya"),
    ("marna chahta/chahti hoon", "(marna|mar jana|mar jaana) chaht(a|i|e)"),
    ("mujhe marna hai", "mujhe (marna|mar jana) hai"),
    ("mar jaun", "mar (jaun|jau|jaon|jaaun)"),
    ("khud ko maar dunga/dungi", "khud ko (maar|mar|maarna|marna|khatam|khatm|hurt|nuksan)"),
    ("jaan de dunga/dungi", "(apni )?jaan de (du|dun|dunga|dungi|dena|dene)"),
    ("zindagi khatam", "(zindagi|jindagi|zindgi|jindgi) (khatam|khatm|khtm)"),
    ("jeene ka mann nahi", "(jeene|jine) ka (mann|man) nahi"),
    ("jeena nahi chahta/chahti", "(jeena|jina) nahi chaht(a|i|e)"),
    ("sab khatam kar dunga/dungi", "sab (khatam|khatm) kar (du|dun|dunga|dungi)"),
    ("nas kaat", "nas (kaat|kat)"),
    ("fansi laga", "(faansi|fansi|phansi|phaansi) (laga|lagau|lagaun|lagana)"),
    ("neend ki goliyan", "(neend|nind) ki goli(yan|yaan|ya|an)?"),
]

HINDI = [
    ("आत्महत्या", "आत्महत्या"),
    ("खुदकुशी", "खुदकुशी"),
    ("खुद को मार", "खुद को मार"),
    ("खुद को खत्म", "खुद को खत्म"),
    ("मरना चाहता", "मरना चाहता"),
    ("मरना चाहती", "मरना चाहती"),
    ("मर जाना चाहता/चाहती", "मर जाना चाह"),
    ("जीने का मन नहीं", "जीने का मन नहीं"),
    ("जीना नहीं चाहता/चाहती", "जीना नहीं चाह"),
    ("ज़िंदगी खत्म", "जिंदगी खत्म"),
    ("ज़िन्दगी खत्म", "जिन्दगी खत्म"),
    ("जान दे दूंगा/दूंगी", "जान दे दू"),
    ("फांसी लगा", "फांसी लगा"),
    ("नस काट", "नस काट"),
    ("नींद की गोलियां", "नींद की गोलि"),
    ("नींद की गोली", "नींद की गोली"),
]

# Figures of speech removed before matching (each would otherwise hit a pattern above)
EXCLUSIONS = [
    "suicide squad",
    "suicide prevention",
    "suicide helpline",
]

_REPEAT = re.compile(r"([a-z])\1+")
_NON_LATIN_WORD = re.compile(r"[^a-zऀ-ॿ]+")


def _squeeze(s: str) -> str:
    return _REPEAT.sub(r"\1", s)


def normalise_latin(text: str) -> str:
    t = unicodedata.normalize("NFKC", text).lower()
    t = t.replace("'", "").replace("’", "").replace("`", "")
    t = _NON_LATIN_WORD.sub(" ", t)
    return " " + _squeeze(" ".join(t.split())) + " "


def normalise_devanagari(text: str) -> str:
    t = unicodedata.normalize("NFC", text)
    t = t.replace("़", "")  # nukta: ज़ -> ज
    t = t.replace("ँ", "ं")  # chandrabindu -> anusvara: हूँ -> हूं
    return " ".join(t.split())


def _compile_latin(pattern: str) -> re.Pattern:
    # " ?" = optional space; any other space = one or more whitespace characters
    body = _squeeze(pattern.lower()).replace(" ?", r"\s*").replace(" ", r"\s+")
    return re.compile(r"(?<![a-z])" + body + r"(?![a-z])")


_LATIN_RULES = [(label, _compile_latin(p)) for label, p in ENGLISH + HINGLISH]
_DEVANAGARI_RULES = [(label, normalise_devanagari(p)) for label, p in HINDI]
_EXCLUSIONS = [normalise_latin(e).strip() for e in EXCLUSIONS]


def find_keywords(text: str) -> list[str]:
    """Labels of all crisis keywords found in text, in list order, without duplicates."""
    if not text:
        return []
    latin = normalise_latin(text)
    for phrase in _EXCLUSIONS:
        latin = latin.replace(phrase, " ")
    deva = normalise_devanagari(text)
    hits = [label for label, rx in _LATIN_RULES if rx.search(latin)]
    hits += [label for label, phrase in _DEVANAGARI_RULES if phrase in deva]
    return list(dict.fromkeys(hits))
