/**
 * Web Speech TTS Voice Alert Announcement Service
 * SATYA-GPT
 */

export const speakVoiceAlert = (verdict = 'unverified', isHindi = false) => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  try {
    window.speechSynthesis.cancel();

    let text = '';
    if (verdict === 'suspicious' || verdict === 'fake' || verdict === 'malicious') {
      text = isHindi
        ? 'चेतावनी! संदिग्ध संकेत मिले हैं। इस लिंक या पेमेंट पर सावधानी बरतें।'
        : 'Warning! Suspicious threat indicators detected. Do not share OTPs, passwords, or PINs.';
    } else if (verdict === 'no_known_indicators') {
      text = isHindi
        ? 'प्रारंभिक जांच में कोई ज्ञात खतरा नहीं मिला। यह पूर्ण सुरक्षा की गारंटी नहीं है।'
        : 'Initial checks found no known indicators. This does not guarantee safety.';
    } else if (verdict === 'unverified') {
      text = isHindi
        ? 'असत्यापित सामग्री। बाहरी जांच उपलब्ध नहीं है या नहीं की गई है।'
        : 'Content is unverified. External verification has not been performed or is unavailable.';
    } else {
      text = isHindi
        ? 'सिम्युलेटेड टेलीमेट्री इवेंट चयनित।'
        : 'Telemetry event selected.';
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.lang = isHindi ? 'hi-IN' : 'en-US';

    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.warn('Voice alert speech synthesis notice:', err);
  }
};
