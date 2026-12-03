const express = require('express');
const path = require('path');
const app = express();

app.use(express.json({ limit: '20mb' }));
app.use(express.static(__dirname));

function base64ToBlob(dataUrl) {
  const parts = dataUrl.split(';base64,');
  const mime = parts[0].split(':')[1] || 'image/jpeg';
  const buf = Buffer.from(parts[1], 'base64');
  return new Blob([buf], { type: mime });
}

app.post('/api/try-on', async (req, res) => {
  const { personImg, clothImg, category } = req.body;
  if (!personImg || !clothImg) {
    return res.json({ success: false, message: 'እባክዎ ሁለቱንም ፎቶዎች ያስገቡ!' });
  }

  try {
    const { Client } = await import('@gradio/client');
    const hfOptions = process.env.HF_TOKEN ? { hf_token: process.env.HF_TOKEN } : {};
    const personBlob = base64ToBlob(personImg);
    const clothBlob = base64ToBlob(clothImg);

    // 1. ፈጣኑን Kolors Virtual Try-On መሞከር
    try {
      const c1 = await Client.connect('Kwai-Kolors/Kolors-Virtual-Try-On', hfOptions);
      const r1 = await c1.predict('/tryon', {
        person_img: personBlob,
        garment_img: clothBlob,
        seed: 0,
        randomize_seed: true
      });
      const out1 = r1?.data?.[0];
      const url1 = typeof out1 === 'string' ? out1 : out1?.url;
      if (url1) return res.json({ success: true, resultUrl: url1 });
    } catch (e1) {}

    // 2. ሁለተኛ አማራጭ IDM-VTON መሞከር
    const c2 = await Client.connect('yisol/IDM-VTON', hfOptions);
    const r2 = await c2.predict('/tryon', {
      dict: { background: personBlob, layers: [], composite: null },
      garm_img: clothBlob,
      garment_des: category || 'traditional outfit',
      is_checked: true,
      is_checked_crop: false,
      denoise_steps: 20,
      seed: 42
    });

    const out2 = r2?.data?.[0];
    const url2 = typeof out2 === 'string' ? out2 : out2?.url;
    if (url2) return res.json({ success: true, resultUrl: url2 });

    return res.json({ success: false, message: 'AI ሰርቨሩ አሁን ተጨናንቋል፣ ከ10 ሰከንድ በኋላ እንደገና ይሞክሩ።' });
  } catch (err) {
    return res.json({
      success: false,
      message: '⚠️ AI ሰርቨሩ ስራ በዝቶበታል (Queue) — እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ።'
    });
  }
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`AI Virtual Try-On running on port ${PORT}`));
