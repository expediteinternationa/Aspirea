export default async function run(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const shots = [
    ['/', 'home-v2'],
    ['/corporate/about-us', 'about-v2'],
    ['/services', 'services-v2'],
    ['/projects', 'projects-v2'],
  ];
  const out = [];
  for (const [path, name] of shots) {
    await page.goto(`http://localhost:3005${path}`, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `.audit/${name}.png`, fullPage: true });
    out.push({ path, name });
  }
  return out;
}
