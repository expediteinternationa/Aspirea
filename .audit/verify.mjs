export default async function run(page) {
  const out = {};
  // Services hero: CMS string wrapped in outer span
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://localhost:3005/services', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => { });
  await page.waitForTimeout(1200);
  out.services = await page.evaluate(() => {
    const h1 = document.querySelector('.hero h1');
    const spans = Array.from(h1.querySelectorAll('span')).map((s) => ({ text: s.textContent.slice(0, 40), color: getComputedStyle(s).color }));
    return { h1Color: getComputedStyle(h1).color, spans };
  });
  // About hero: JSX fragment with direct span
  await page.goto('http://localhost:3005/corporate/about-us', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => { });
  await page.waitForTimeout(1200);
  out.about = await page.evaluate(() => {
    const h1 = document.querySelector('.hero h1');
    const spans = Array.from(h1.querySelectorAll('span')).map((s) => ({ text: s.textContent.slice(0, 40), color: getComputedStyle(s).color }));
    return { h1Color: getComputedStyle(h1).color, spans };
  });
  // Home hero
  await page.goto('http://localhost:3005/', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => { });
  await page.waitForTimeout(1200);
  out.home = await page.evaluate(() => {
    const h1 = document.querySelector('.hero h1');
    const spans = Array.from(h1.querySelectorAll('span')).map((s) => ({ text: s.textContent.slice(0, 40), color: getComputedStyle(s).color }));
    return { h1Color: getComputedStyle(h1).color, spans };
  });
  // Mobile about paragraph width
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://localhost:3005/', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => { });
  await page.waitForTimeout(1000);
  out.mobileAbout = await page.evaluate(() => {
    const p = document.querySelector('.about-copy > p:not(.eyebrow)');
    const r = p.getBoundingClientRect();
    return { pRight: Math.round(r.right), vw: window.innerWidth, bodySW: document.body.scrollWidth };
  });
  return out;
}
