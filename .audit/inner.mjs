export default async function run(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const out = [];
  for (const [path, name] of [
    ['/corporate/ethics', 'ethics-v2'],
    ['/interior-cost-calculator', 'calculator-v2'],
    ['/corporate/awards', 'awards-v2'],
    ['/contact', 'contact-v2'],
  ]) {
    await page.goto(`http://localhost:3005${path}`, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => { });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `.audit/${name}.png`, fullPage: true });
    out.push({ path, name, overflow: await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) });
  }
  return out;
}
