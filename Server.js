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

  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const hfToken = (process.env.HF_TOKEN || '').trim();

  try {
    const p1 = parseBase64(personImg);
    const p2 = parseBase64(clothImg);

    // 1. በGemini 3.5 Flash Lite የሰውየውን እና የልብሱን ዝርዝር መግለጫ መፍጠር
    let generatedPrompt = `A photorealistic full body photo of a young Ethiopian man wearing a ${category || 'grey polo shirt with black collar and cuffs'}, standing outdoors, natural lighting, high resolution`;

    if (geminiKey) {
      const descPrompt = `Analyze Image 1 (a person) and Image 2 (a garment: ${category || 'outfit'}). Write a detailed, photorealistic photography prompt in English describing the exact person from Image 1 (ethnicity, face shape, hair, beard, body build, pose, and background) wearing the exact garment from Image 2 (exact color, collar, sleeves, fabric). Return ONLY the prompt text.`;
      const host = 'generativelanguage' + '.' + 'googleapis' + '.' + 'com';
      const apiUrl = `https://${host}/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiKey)}`;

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
      const txt = gData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (txt) generatedPrompt = txt;
    }

    // 2. በHugging Face FLUX.1-schnell (በHF_TOKEN ያለ ንብ ምስል በ3 ሰከንድ የሚሰራ)
    if (hfToken) {
      const hfHost = 'router' + '.' + 'huggingface' + '.' + 'co';
      const hfRes = await fetch(`https://${hfHost}/hf-inference/models/black-forest-labs/FLUX.1-schnell`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${hfToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ inputs: generatedPrompt })
      });

      if (hfRes.ok) {
        const buf = Buffer.from(await hfRes.arrayBuffer());
        return res.json({
          success: true,
          resultUrl: `data:image/jpeg;base64,${buf.toString('base64')}`
        });
      }
    }

    return res.json({
      success: false,
      message: '⚠️ Render Environment ላይ HF_TOKEN መግባቱን ያረጋግጡ (ወይም ከ45 ሰከንድ በኋላ እንደገና ይሞክሩ)።'
    });
  } catch (err) {
    return res.json({ success: false, message: '⚠️ የሰርቨር ስህተት: ' + err.message });
  }
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`AI Virtual Try-On running on port ${PORT}`));
