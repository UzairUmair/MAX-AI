const COMMON_URDU_WORDS: Record<string, string> = {
  "آپ": "aap", "میں": "main", "ہم": "hum", "تم": "tum", "یہ": "yeh", "وہ": "woh",
  "ہے": "hai", "ہیں": "hain", "ہوں": "hoon", "تھا": "tha", "تھی": "thi", "تھے": "thay",
  "کیا": "kya", "کیوں": "kyun", "کیسے": "kaise", "کون": "kaun", "کہاں": "kahan", "کب": "kab",
  "نہیں": "nahi", "نہی": "nahi", "ہاں": "haan", "جی": "ji", "اور": "aur", "لیکن": "lekin",
  "کو": "ko", "کی": "ki", "کا": "ka", "کے": "ke", "سے": "se", "پر": "par", "لئے": "liye",
  "کر": "kar", "کرو": "karo", "کریں": "karein", "کرنا": "karna", "رہا": "raha", "رہی": "rahi", "رہے": "rahe",
  "کھول": "khol", "کھولو": "kholo", "چلاو": "chalao", "چلاؤ": "chalao", "دیا": "diya", "گیا": "gaya",
  "اب": "ab", "ابھی": "abhi", "ایک": "ek", "پھر": "phir", "بھی": "bhi", "بس": "bas",
  "میرا": "mera", "میری": "meri", "میرے": "mere", "اپنا": "apna", "اپنی": "apni", "اپنے": "apne",
  "مجھے": "mujhe", "تمہیں": "tumhein", "آپکو": "aapko", "آپ کو": "aap ko", "آج": "aaj", "کل": "kal",
  "چاہتا": "chahta", "چاہتی": "chahti", "چاہیں": "chahein", "بتائیں": "batayein", "بتاؤ": "batao", "بولیں": "bolein",
  "ٹھیک": "theek", "تیار": "tayyar", "وقت": "waqt", "شام": "shaam", "صبح": "subah", "سر": "sir",
};

const URDU_CHARACTERS: Record<string, string> = {
  "ا": "a", "آ": "aa", "ب": "b", "پ": "p", "ت": "t", "ٹ": "t", "ث": "s", "ج": "j", "چ": "ch",
  "ح": "h", "خ": "kh", "د": "d", "ڈ": "d", "ذ": "z", "ر": "r", "ڑ": "r", "ز": "z", "ژ": "zh",
  "س": "s", "ش": "sh", "ص": "s", "ض": "z", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh", "ف": "f",
  "ق": "q", "ک": "k", "گ": "g", "ل": "l", "م": "m", "ن": "n", "ں": "n", "و": "o", "ؤ": "o",
  "ہ": "h", "ھ": "h", "ء": "", "ئ": "i", "ی": "i", "ے": "e", "ۓ": "e", "ۂ": "h",
};

const COMMON_HINDI_WORDS: Record<string, string> = {
  "आप": "aap", "मैं": "main", "हम": "hum", "तुम": "tum", "यह": "yeh", "ये": "yeh", "वह": "woh", "वो": "woh",
  "है": "hai", "हैं": "hain", "हूँ": "hoon", "हूं": "hoon", "था": "tha", "थी": "thi", "थे": "thay",
  "क्या": "kya", "क्यों": "kyun", "कैसे": "kaise", "कौन": "kaun", "कहाँ": "kahan", "कहां": "kahan", "कब": "kab",
  "नहीं": "nahi", "नही": "nahi", "हाँ": "haan", "हां": "haan", "जी": "ji", "और": "aur", "लेकिन": "lekin",
  "को": "ko", "की": "ki", "का": "ka", "के": "ke", "से": "se", "पर": "par", "लिए": "liye",
  "कर": "kar", "करो": "karo", "करें": "karein", "करना": "karna", "रहा": "raha", "रही": "rahi", "रहे": "rahe",
  "खोल": "khol", "खोलो": "kholo", "चलाओ": "chalao", "दिया": "diya", "गया": "gaya", "गई": "gayi",
  "अब": "ab", "अभी": "abhi", "एक": "ek", "फिर": "phir", "भी": "bhi", "बस": "bas",
  "मेरा": "mera", "मेरी": "meri", "मेरे": "mere", "अपना": "apna", "अपनी": "apni", "अपने": "apne",
  "मुझे": "mujhe", "तुम्हें": "tumhein", "आपको": "aapko", "आज": "aaj", "कल": "kal",
  "चाहता": "chahta", "चाहती": "chahti", "चाहिए": "chahiye", "बताएं": "batayein", "बताओ": "batao", "बोलो": "bolo",
  "ठीक": "theek", "तैयार": "tayyar", "समय": "waqt", "शाम": "shaam", "सुबह": "subah", "सर": "sir",
  "यूट्यूब": "youtube", "क्रोम": "chrome", "स्पॉटिफाई": "spotify", "व्हाट्सऐप": "whatsapp",
  "कैलकुलेटर": "calculator", "सेटिंग्स": "settings", "कोड": "code", "वी": "V", "एस": "S", "मैक्स": "MAX",
};

const DEVANAGARI_VOWELS: Record<string, string> = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri",
  "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
};

const DEVANAGARI_CONSONANTS: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v",
  "श": "sh", "ष": "sh", "स": "s", "ह": "h", "क़": "q", "ख़": "kh", "ग़": "gh", "ज़": "z", "फ़": "f", "ड़": "r", "ढ़": "rh",
};

const DEVANAGARI_MATRAS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
};

function romanizeDevanagariWord(word: string): string {
  const known = COMMON_HINDI_WORDS[word];
  if (known) return known;
  const characters = [...word.normalize("NFC")];
  let result = "";
  for (let index = 0; index < characters.length; index += 1) {
    const character = characters[index];
    const consonant = DEVANAGARI_CONSONANTS[character];
    if (consonant) {
      const next = characters[index + 1];
      if (next === "्") {
        result += consonant;
        index += 1;
      } else if (DEVANAGARI_MATRAS[next]) {
        result += consonant + DEVANAGARI_MATRAS[next];
        index += 1;
      } else {
        result += `${consonant}a`;
      }
      continue;
    }
    if (DEVANAGARI_VOWELS[character]) result += DEVANAGARI_VOWELS[character];
    else if (character === "ं" || character === "ँ") result += "n";
    else if (character === "ः") result += "h";
  }
  return result;
}

export function containsUrduScript(value: string): boolean {
  return /[\u0600-\u06FF]/u.test(value || "");
}

export function containsDevanagariScript(value: string): boolean {
  return /[\u0900-\u097F]/u.test(value || "");
}

export function romanizeUrduScript(value: string): string {
  if (!containsUrduScript(value) && !containsDevanagariScript(value)) return value;
  // Keep combining marks scoped to their own Unicode block; a global Mark
  // class would accidentally strip Hindi vowel signs before conversion.
  return String(value).replace(/[\u0600-\u06FF]+/gu, (word) => {
    const clean = word.replace(/[َُِّْٰٓٔ]/gu, "");
    return COMMON_URDU_WORDS[clean] || [...clean].map((character) => URDU_CHARACTERS[character] ?? "").join("");
  }).replace(/[\u0900-\u097F]+/gu, (word) => romanizeDevanagariWord(word))
    .replace(/\s+/g, " ")
    .trim();
}
