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

function base64ToBlob(dataUrl) {
  const { mimeType, data } = parseBase64(dataUrl);
  return new Blob([Buffer.from(data, 'base64')], { type: mimeType });
}

app.post('/api/try-on', async (req, res) => {
  const { personImg, clothImg, category } = req.body;
  if (!personImg || !clothImg) {
    return res.json({ success: false, message: 'እባክዎ ሁለቱንም ፎቶዎች ያስገቡ!' });
  }

  // 1. በGoogle Gemini Image Editing (ፈጣን እና ያለ Queue የሚሰራ)
  if (process.env.GEMINI_API_KEY) {
    try {
      const p1 = parseBase64(personImg);
      const p2 = parseBase64(clothImg);
      const prompt = `Edit the first image so the person in the first image is wearing the exact clothing/outfit (${category || 'outfit'}) shown in the second image. Keep the person's face, body pose, skin tone, and background from the first image completely unchanged and natural.`;

      const gRes = await fetch(
        `https://googleapis.com{process.env.GEMINI_API_KEY}`,
        {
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
        }
      );
      const gData = await gRes.json();
      const parts = gData?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find(pt => pt.inlineData && pt.inlineData.data);
      if (imgPart) {
        const mime = imgPart.inlineData.mimeType || 'image/png';
        return res.json({ success: true, resultUrl: `data:${mime};base64,${imgPart.inlineData.data}` });
      }
    } catch (e) {}
  }

  // 2. ተለዋጭ Hugging Face Try-On Spaces
  const spaces = ['Kwai-Kolors/Kolors-Virtual-Try-On', 'yisol/IDM-VTON', 'levihsu/OOTDiffusion'];
  const hfOptions = process.env.HF_TOKEN ? { hf_token: process.env.HF_TOKEN } : {};
  const personBlob = base64ToBlob(personImg);
  const clothBlob = base64ToBlob(clothImg);

  try {
    const { Client } = await import('@gradio/client');
    for (const sp of spaces) {
      try {
        const client = await Client.connect(sp, hfOptions);
        const payload = sp.includes('IDM-VTON')
          ? { dict: { background: personBlob, layers: [], composite: null }, garm_img: clothBlob, garment_des: category || 'outfit', is_checked: true, is_checked_crop: false, denoise_steps: 20, seed: 42 }
          : { person_img: personBlob, garment_img: clothBlob, seed: 0, randomize_seed: true };

        const result = await client.predict('/tryon', payload);
        const out = result?.data?.[0];
        const url = typeof out === 'string' ? out : out?.url;
        if (url) return res.json({ success: true, resultUrl: url });
      } catch (innerErr) {}
    }
  } catch (e) {}

  return res.json({
    success: false,
    message: '⚠️ Render Environment ላይ GEMINI_API_KEY ያስገቡ (ወይም ከጥቂት ሰከንድ በኋላ እንደገና ይሞክሩ)።'
  });
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`AI Virtual Try-On running on port ${PORT}`));
