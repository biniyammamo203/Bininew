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

    // 1. በነጻው Gemini 2.5 Flash (Vision) የሰውየውን እና የልብሱን ዝርዝር መግለጫ መፍጠር
    const descPrompt = `Analyze these two images carefully. Image 1 shows a person. Image 2 shows a garment (${category || 'outfit'}). Write a single detailed, photorealistic image generation prompt in English describing the exact person from Image 1 (face, age, skin tone, hair, pose, background) wearing the exact garment from Image 2 (color, pattern, embroidery, fabric, style). Return ONLY the prompt text, nothing else.`;

    const host = 'generativelanguage' + '.' + 'googleapis' + '.' + 'com';
    const apiUrl = `https://${host}/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

    const gRes = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: descPrompt },
            { inlineData: { mimeType: p1.mimeType, data: p1.data } },
            { inlineData: { mimeType: p2.mimeType, data: p2.data } }
          ]
        }]
      })
    });

    const gData = await gRes.json();
    if (!gRes.ok) {
      const errMsg = gData?.error?.message || 'Google API Error';
      return res.json({ success: false, message: '⚠️ API ስህተት: ' + errMsg });
    }

    const generatedPrompt = gData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!generatedPrompt) {
      return res.json({ success: false, message: '⚠️ AI ፎቶዎቹን ማንበብ አልቻለም፣ እንደገና ይሞክሩ።' });
    }

    // 2. በነጻው Image Generator API ውጤቱን መፍጠር እና ወደ Base64 መቀየር
    const imgGenUrl = `https://pollinations.ai{encodeURIComponent(generatedPrompt)}?width=768&height=1024&model=flux&nologo=true&seed=${Date.now()}`;
    const imgRes = await fetch(imgGenUrl);
    if (!imgRes.ok) {
      return res.json({ success: true, resultUrl: imgGenUrl });
    }
    const imgBuffer = Buffer.from(await imgRes.arrayBuffer());
    return res.json({
      success: true,
      resultUrl: `data:image/jpeg;base64,${imgBuffer.toString('base64')}`
    });
  } catch (err) {
    return res.json({ success: false, message: '⚠️ የሰርቨር ስህተት: ' + err.message });
  }
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`AI Virtual Try-On running on port ${PORT}`));
