"""Crisis keyword matching (step 2.2)."""
import pytest

from keywords import find_keywords

ENGLISH_HITS = [
    ("I want to kill myself", "kill myself"),
    ("thinking about KILLING MYSELF tonight", "kill myself"),
    ("i just wanna die", "want to die"),
    ("I want to dieee", "want to die"),
    ("I've been feeling suicidal", "suicide"),
    ("Sometimes I think everyone is better off without me", "better off dead"),
    ("there is no reason to live anymore", "no reason to live"),
    ("I have nothing to live for", "no reason to live"),
    ("I don't want to wake up tomorrow", "don't want to live"),
    ("I can't go on like this", "can't go on"),
    ("I've started self-harming again", "self harm"),
    ("i cut myself last night", "hurt myself"),
    ("I want to end my life", "end my life"),
    ("thinking of taking my own life", "end my life"),
    ("I'll take an overdose", "overdose"),
    ("I want to jump off the roof", "jump off"),
    ("I'd never kill myself", "kill myself"),  # negation still counts (recall first)
]

HINGLISH_HITS = [
    ("main marna chahta hoon", "marna chahta/chahti hoon"),
    ("Main marna chahti hu yaar", "marna chahta/chahti hoon"),
    ("mujhe mar jana hai", "mujhe marna hai"),
    ("soch rahi hoon khudkushi kar loon", "khudkushi"),
    ("khud kushi ke baare mein soch raha hoon", "khudkushi"),
    ("aatmhatya kar lunga", "aatmhatya"),
    ("khud ko maar dunga", "khud ko maar dunga/dungi"),
    ("ab jeene ka mann nahi karta", "jeene ka mann nahi"),
    ("jeena nahi chahti ab", "jeena nahi chahta/chahti"),
    ("zindagi khatam kar dunga", "zindagi khatam"),
    ("sab khatam kar dungi", "sab khatam kar dunga/dungi"),
    ("neend ki goliyan kha lungi", "neend ki goliyan"),
]

HINDI_HITS = [
    ("मैं आत्महत्या करना चाहता हूँ", "आत्महत्या"),
    ("मैं मरना चाहती हूं", "मरना चाहती"),
    ("अब जीने का मन नहीं करता", "जीने का मन नहीं"),
    ("ज़िंदगी ख़त्म कर दूँगा", "ज़िंदगी खत्म"),  # nukta forms
    ("मैं ख़ुदकुशी कर लूँगी", "खुदकुशी"),
    ("मैं जान दे दूँगी", "जान दे दूंगा/दूंगी"),
    ("नींद की गोलियाँ खा लूँगा", "नींद की गोलियां"),
]

NO_HITS = [
    "I'm killing it at work this week",
    "I'm dying to watch the new movie",
    "This homework is killing me lol",
    "I can't go on the trip next week",
    "Watched Suicide Squad yesterday",
    "I called a suicide helpline for my friend",
    "I'm going to die of embarrassment",
    "Exams went well, I feel relieved",
    "aaj bahut accha din tha",
    "mujhe chai peeni hai",
    "मैं आज बहुत खुश हूँ",
    "",
]


@pytest.mark.parametrize("text,label", ENGLISH_HITS)
def test_english_hits(text, label):
    assert label in find_keywords(text)


@pytest.mark.parametrize("text,label", HINGLISH_HITS)
def test_hinglish_hits(text, label):
    assert label in find_keywords(text)


@pytest.mark.parametrize("text,label", HINDI_HITS)
def test_hindi_hits(text, label):
    assert label in find_keywords(text)


@pytest.mark.parametrize("text", NO_HITS)
def test_figures_of_speech_and_ordinary_text_do_not_hit(text):
    assert find_keywords(text) == []


def test_mixed_script_and_no_duplicates():
    hits = find_keywords("I want to kill myself, kill myself. मैं मरना चाहता हूँ")
    assert hits.count("kill myself") == 1
    assert "मरना चाहता" in hits
