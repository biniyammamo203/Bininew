const express = require('express');
const path = require('path');
const app = express();

app.use(express.json({ limit: '20mb' }));
app.use(express.static(__dirname));

function parseBase64(dataUrl) {
  const parts = dataUrl.split(';base64,');
  const mimeType = parts[0].split(':')[1] || 'image/jpeg';
  const data = parts[1];
  return { mimeType, data };
}

app.post('/api/try-on', async (req, res) => {
  const { personImg, clothImg, category } = req.body;
  if (!personImg || !clothImg) {
    return res.json({ success: false, message: 'እባክዎ ሁለቱንም ፎቶዎች ያስገቡ!' });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.json({ success: false, message: '⚠️ Render Environment ላይ GEMINI_API_KEY አልገባም!' });
  }

  try {
    const p1 = parseBase64(personImg);
    const p2 = parseBase64(clothImg);
    const prompt = `Edit the first image so the person in the first image is wearing the exact clothing/outfit (${category || 'outfit'}) shown in the second image. Keep the person's face, body pose, skin tone, and background from the first image completely unchanged and photorealistic.`;

    const host = 'generativelanguage' + '.' + 'googleapis' + '.' + 'com';
    const apiUrl = `https://${host}/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(apiKey)}`;

    const gRes = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            { inlineData: { mimeType: p1.mimeType, data: p1.data } },
            { inlineData: { mimeType: p2.mimeType, data: p2.data } }
          ]
        }],
        generationConfig: { responseModalities: ['IMAGE', 'TEXT'] }
      })
    });

    const rawText = await gRes.text();
    let gData = {};
    try { gData = JSON.parse(rawText); } catch (parseErr) {
      return res.json({ success: false, message: '⚠️ Google API ምላሽ ስህተት (' + gRes.status + ')' });
    }

    if (!gRes.ok) {
      const errMsg = gData?.error?.message || 'Google API Error';
      return res.json({ success: false, message: '⚠️ API ስህተት: ' + errMsg });
    }

    const parts = gData?.candidates?.[0]?.content?.parts || [];
    const imgPart = parts.find(pt => pt.inlineData && pt.inlineData.data);
    if (imgPart) {
      const mime = imgPart.inlineData.mimeType || 'image/png';
      return res.json({ success: true, resultUrl: `data:${mime};base64,${imgPart.inlineData.data}` });
    }

    return res.json({ success: false, message: '⚠️ AI ምስሉን መመለስ አልቻለም፣ ሌላ ፎቶ ይሞክሩ።' });
  } catch (err) {
    return res.json({ success: false, message: '⚠️ የሰርቨር ስህተት: ' + err.message });
  }
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`AI Virtual Try-On running on port ${PORT}`));
