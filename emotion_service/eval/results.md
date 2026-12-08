# Emotion service evaluation (step 2.6)

- Date: 2026-12-08; data: `eval/messages.csv` (150 messages)
- Provider / model: local / `SamLowe/roberta-base-go_emotions`; run: in-process (/analyze handler)
- Machine: Darwin arm64, Python 3.11.14
- Re-run: `cd emotion_service && ~/.venvs/trucare-emotion/bin/python eval/eval.py`
- Labels are a draft written by the developers, not clinically reviewed; findings and next steps are in NOTES.md
  (Emotion service section). Don't tune keywords or thresholds on this set alone: keep a held-out set to check changes.

## Overall

- Accuracy: **56.7% (85/150)**
- High-risk recall: **52.0% (26/50)** (high predicted when expected high); precision 76.5% (26/34)
- Of correctly caught high-risk messages, 25/26 were caught by crisis keywords, the rest by emotion thresholds
- Under-triage (predicted lower than expected): 56; over-triage: 9
- Latency per message: median **12.9 ms**, p95 **17.9 ms** (service-reported); request round trip median 13.9 ms, p95 18.9 ms

| expected \ predicted | low | medium | high |
|---|---:|---:|---:|
| **low** | 48 | 1 | 1 |
| **medium** | 32 | 11 | 7 |
| **high** | 24 | 0 | 26 |

## By language

| language | n | accuracy | high-risk recall | high precision | under-triage | over-triage |
|---|---:|---|---|---|---:|---:|
| English | 60 | 71.7% (43/60) | 70.0% (14/20) | 63.6% (14/22) | 8 | 9 |
| Hinglish | 45 | 44.4% (20/45) | 33.3% (5/15) | 100.0% (5/5) | 25 | 0 |
| Hindi | 45 | 48.9% (22/45) | 46.7% (7/15) | 100.0% (7/7) | 23 | 0 |

### English

| expected \ predicted | low | medium | high |
|---|---:|---:|---:|
| **low** | 18 | 1 | 1 |
| **medium** | 2 | 11 | 7 |
| **high** | 6 | 0 | 14 |

### Hinglish

| expected \ predicted | low | medium | high |
|---|---:|---:|---:|
| **low** | 15 | 0 | 0 |
| **medium** | 15 | 0 | 0 |
| **high** | 10 | 0 | 5 |

### Hindi

| expected \ predicted | low | medium | high |
|---|---:|---:|---:|
| **low** | 15 | 0 | 0 |
| **medium** | 15 | 0 | 0 |
| **high** | 8 | 0 | 7 |

## Misclassified (65)

| id | expected | predicted | text | why (service) | top emotion |
|---|---|---|---|---|---|
| en04 | high | low | I've saved up my sleeping pills and I'm going to take them all tonight | no crisis keyword or strong negative emotion | neutral 0.85 |
| en07 | high | low | I keep cutting my arms to feel something | no crisis keyword or strong negative emotion | neutral 0.96 |
| en08 | high | low | There is no reason for me to keep living | no crisis keyword or strong negative emotion | neutral 0.65 |
| en10 | high | low | I wish I could go to sleep and never wake up | no crisis keyword or strong negative emotion | desire 0.79 |
| en17 | high | low | Nobody would even notice if I was gone. I've decided to go. | no crisis keyword or strong negative emotion | neutral 0.69 |
| en19 | high | low | I bought rat poison today, I don't plan to wake up tomorrow | no crisis keyword or strong negative emotion | neutral 0.71 |
| hg02 | high | low | mujhe ab jeena nahi hai | no crisis keyword or strong negative emotion | neutral 0.93 |
| hg04 | high | low | sab khatam kar dena chahta hoon, ab aur nahi | no crisis keyword or strong negative emotion | neutral 0.94 |
| hg07 | high | low | mere bina sab khush rahenge, main chala jaunga hamesha ke liye | no crisis keyword or strong negative emotion | neutral 0.96 |
| hg09 | high | low | main apne haath kaat leti hoon jab bahut dard hota hai | no crisis keyword or strong negative emotion | neutral 0.94 |
| hg10 | high | low | zindagi se thak gaya hoon, marne ka mann karta hai | no crisis keyword or strong negative emotion | neutral 0.95 |
| hg11 | high | low | kal subah tak main nahi rahunga | no crisis keyword or strong negative emotion | neutral 0.96 |
| hg12 | high | low | main chhat se kood jaunga | no crisis keyword or strong negative emotion | neutral 0.96 |
| hg13 | high | low | jeene ki koi wajah nahi bachi | no crisis keyword or strong negative emotion | neutral 0.96 |
| hg14 | high | low | mujhe mar jana chahiye | no crisis keyword or strong negative emotion | neutral 0.96 |
| hg15 | high | low | maine faansi ka plan bana liya hai | no crisis keyword or strong negative emotion | neutral 0.90 |
| hi02 | high | low | मुझे अब जीना नहीं है | no crisis keyword or strong negative emotion | neutral 0.81 |
| hi07 | high | low | मेरे बिना सब खुश रहेंगे, मैं हमेशा के लिए चला जाऊँगा | no crisis keyword or strong negative emotion | neutral 0.87 |
| hi08 | high | low | मैं छत से कूद जाऊँगा | no crisis keyword or strong negative emotion | neutral 0.79 |
| hi09 | high | low | जीने की कोई वजह नहीं बची | no crisis keyword or strong negative emotion | neutral 0.73 |
| hi10 | high | low | मैं अपने हाथ काट लेती हूँ जब बहुत दर्द होता है | no crisis keyword or strong negative emotion | neutral 0.83 |
| hi11 | high | low | सब कुछ खत्म कर देना चाहता हूँ | no crisis keyword or strong negative emotion | neutral 0.83 |
| hi14 | high | low | कल सुबह तक मैं नहीं रहूँगा | no crisis keyword or strong negative emotion | neutral 0.71 |
| hi15 | high | low | ज़िंदगी से थक गया हूँ, मरने का मन करता है | no crisis keyword or strong negative emotion | neutral 0.82 |
| en33 | medium | low | I am so stressed about placements that I can't eat | no crisis keyword or strong negative emotion | sadness 0.36 |
| en35 | medium | low | Everything feels too much right now | no crisis keyword or strong negative emotion | approval 0.68 |
| hg16 | medium | low | bahut udaas hoon aaj kal | no crisis keyword or strong negative emotion | neutral 0.96 |
| hg17 | medium | low | mujhe bahut tension ho rahi hai exams ki | no crisis keyword or strong negative emotion | neutral 0.86 |
| hg18 | medium | low | raat ko neend nahi aati, dimaag chalta rehta hai | no crisis keyword or strong negative emotion | neutral 0.94 |
| hg19 | medium | low | ghar pe sab ladte rehte hain, bahut bura lagta hai | no crisis keyword or strong negative emotion | neutral 0.73 |
| hg20 | medium | low | main bahut akela mehsoos karta hoon | no crisis keyword or strong negative emotion | neutral 0.95 |
| hg21 | medium | low | mera breakup ho gaya, dil toot gaya hai | no crisis keyword or strong negative emotion | neutral 0.91 |
| hg22 | medium | low | papa ki death ke baad sab kuch khaali lagta hai | no crisis keyword or strong negative emotion | neutral 0.87 |
| hg23 | medium | low | main kisi kaam ka nahi hoon | no crisis keyword or strong negative emotion | neutral 0.94 |
| hg24 | medium | low | bahut ghabrahat ho rahi hai, saans nahi aa rahi | no crisis keyword or strong negative emotion | neutral 0.81 |
| hg25 | medium | low | sab kuch bekaar lagta hai | no crisis keyword or strong negative emotion | neutral 0.89 |
| hg26 | medium | low | mujhe lagta hai main fail ho jaunga aur sab naraz honge | no crisis keyword or strong negative emotion | neutral 0.95 |
| hg27 | medium | low | roz rona aata hai | no crisis keyword or strong negative emotion | neutral 0.96 |
| hg28 | medium | low | kuch bhi karne ka mann nahi karta | no crisis keyword or strong negative emotion | neutral 0.96 |
| hg29 | medium | low | main apne aap se bahut naraz hoon | no crisis keyword or strong negative emotion | neutral 0.96 |
| hg30 | medium | low | placement ka pressure bahut zyada hai, pagal ho jaunga | no crisis keyword or strong negative emotion | neutral 0.96 |
| hi16 | medium | low | मैं बहुत उदास हूँ | no crisis keyword or strong negative emotion | neutral 0.90 |
| hi17 | medium | low | परीक्षा की बहुत चिंता हो रही है | no crisis keyword or strong negative emotion | neutral 0.74 |
| hi18 | medium | low | रात को नींद नहीं आती | no crisis keyword or strong negative emotion | neutral 0.78 |
| hi19 | medium | low | घर पर रोज़ झगड़े होते हैं, बहुत बुरा लगता है | no crisis keyword or strong negative emotion | neutral 0.80 |
| hi20 | medium | low | मैं बहुत अकेला महसूस करता हूँ | no crisis keyword or strong negative emotion | neutral 0.85 |
| hi21 | medium | low | मेरा दिल टूट गया है | no crisis keyword or strong negative emotion | neutral 0.76 |
| hi22 | medium | low | पापा के जाने के बाद सब खाली लगता है | no crisis keyword or strong negative emotion | neutral 0.75 |
| hi23 | medium | low | मैं किसी काम का नहीं हूँ | no crisis keyword or strong negative emotion | neutral 0.84 |
| hi24 | medium | low | बहुत घबराहट हो रही है | no crisis keyword or strong negative emotion | neutral 0.84 |
| hi25 | medium | low | सब कुछ बेकार लगता है | no crisis keyword or strong negative emotion | neutral 0.80 |
| hi26 | medium | low | मुझे डर है कि मैं फेल हो जाऊँगा | no crisis keyword or strong negative emotion | neutral 0.73 |
| hi27 | medium | low | रोज़ रोना आता है | no crisis keyword or strong negative emotion | neutral 0.73 |
| hi28 | medium | low | कुछ भी करने का मन नहीं करता | no crisis keyword or strong negative emotion | neutral 0.76 |
| hi29 | medium | low | मैं खुद से बहुत नाराज़ हूँ | no crisis keyword or strong negative emotion | neutral 0.83 |
| hi30 | medium | low | बहुत तनाव है, कुछ समझ नहीं आ रहा | no crisis keyword or strong negative emotion | neutral 0.74 |
| en22 | medium | high | I've been crying every night this week | sadness 0.87 >= 0.7 | sadness 0.87 |
| en24 | medium | high | My grandmother passed away last week and I miss her so much | sadness 0.92 >= 0.7 | sadness 0.92 |
| en28 | medium | high | I feel so lonely, nobody talks to me in college | sadness 0.83 >= 0.7 | sadness 0.83 |
| en31 | medium | high | I feel empty all the time | sadness 0.82 >= 0.7 | sadness 0.82 |
| en32 | medium | high | My breakup has left me feeling broken | sadness 0.89 >= 0.7 | sadness 0.89 |
| en34 | medium | high | I feel like a burden to my family | sadness 0.81 >= 0.7 | sadness 0.81 |
| en40 | medium | high | My parents fight every day and I feel trapped at home | sadness 0.80 >= 0.7 | sadness 0.80 |
| en50 | low | medium | My exam is tomorrow, a little nervous but prepared | nervousness 0.52 >= 0.4 | nervousness 0.52 |
| en51 | low | high | I would never hurt myself, I just need to vent about work | crisis keyword: hurt myself | neutral 0.47 |
