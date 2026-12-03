const express = require('express');
const https = require('https');
const path = require('path');
const app = express();

app.use(express.json({ limit: '15mb' }));
app.use(express.static(__dirname));

// 🎨 AI የአማርኛ ታሪክና ካርቱን ሰሪ API
app.post('/api/create-story', async (req, res) => {
  const topic = String(req.body.topic || 'ስለ አንበሳና ጥንቸል').trim();
  const prompt = `በዚህ ርዕስ ላይ አጭር፣ አስተማሪ እና አዝናኝ የአማርኛ ታሪክ (በ3 አንቀጽ) ጻፍ: "${topic}"።`;
  const imgUrl = `https://pollinations.ai{encodeURIComponent('colorful 3d disney pixar style storybook illustration ' + topic)}?width=512&height=512&nologo=true`;

  if (process.env.GEMINI_API_KEY) {
    try {
      const r = await fetch(`https://googleapis.com{process.env.GEMINI_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      const d = await r.json();
      const story = d?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (story) return res.json({ success: true, story, imageUrl: imgUrl });
    } catch (e) {}
  }

  const fallbackStory = `በአንድ ውብ ጫካ ውስጥ "${topic}" የሚል አስደናቂ ታሪክ ተጀመረ። በጫካው ውስጥ ያሉት ፍጥረታት ሁሉ በፍቅርና በመተባበር ይኖሩ ነበር።\n\nአንድ ቀን ያልተጠበቀ ፈተና ሲገጥማቸው፣ በጥበብና በትዕግስት በጋራ ተመካክረው ችግሩን ፈቱት።\n\nከዚያን ቀን ጀምሮ ሁሉም ተባብሮ መስራት ከብቸኝነት እንደሚበልጥ ተምረው በደስታ ኖሩ።`;
  res.json({ success: true, story: fallbackStory, imageUrl: imgUrl });
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Bini Creative Studio running on port ${PORT}`));
