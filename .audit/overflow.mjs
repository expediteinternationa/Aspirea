export default async function run(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  const out = [];
  for (const path of ['/', '/corporate/about-us', '/services', '/projects', '/corporate/ethics', '/contact']) {
    await page.goto(`http://localhost:3005${path}`, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => { });
    await page.waitForTimeout(800);
    out.push(await page.evaluate((p) => {
      const html = document.documentElement;
      const body = document.body;
      let culprit = null;
      let max = 0;
      for (const el of body.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (r.right > window.innerWidth + 2 && r.width > 0) {
          if (r.right > max) { max = r.right; culprit = el.tagName + '.' + String(el.className).slice(0, 60); }
        }
      }
      return { path: p, htmlSW: html.scrollWidth, bodySW: body.scrollWidth, vw: window.innerWidth, culprit, max: Math.round(max) };
    }, path));
  }
  return out;
}
