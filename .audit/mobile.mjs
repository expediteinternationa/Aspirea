export default async function run(page) {
  const out = [];
  // Mobile
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, name] of [['/', 'home-mobile'], ['/services', 'services-mobile'], ['/projects', 'projects-mobile'], ['/corporate/about-us', 'about-mobile']]) {
    await page.goto(`http://localhost:3005${path}`, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => { });
    await page.waitForTimeout(1800);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await page.screenshot({ path: `.audit/${name}.png`, fullPage: true });
    out.push({ name, overflow });
  }
  // Tablet
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('http://localhost:3005/', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => { });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: '.audit/home-tablet.png', fullPage: true });
  out.push({ name: 'home-tablet', overflow: await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) });
  return out;
}
